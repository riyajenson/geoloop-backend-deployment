-- GeoLoop: double looping (re-loops) and own-territory merging
--
-- Additive migration. Run once in the Supabase SQL editor.
-- Requires the room-scoped territory schema from girinath/feature
-- (territories.room_id/owner_id, tracking_sessions, room_members,
-- territory_ownership_log) and PostGIS.
--
-- Adds:
--   * territory_reloops: log of re-loops (scored or over the daily cap)
--   * geoloop_build_territory_geom(): path -> territory polygon (+ is_loop)
--   * record_room_loop(): scores one run in one room:
--       first loop       new territory, points = its area
--       re-loop          closed loop >= p_reloop_ratio inside one of your
--                        territories: capture_count + 1, full points
--                        (= loop area) up to p_reloop_cap per territory per
--                        user per day (midnight in p_cap_timezone, default
--                        Asia/Kolkata), then 0 points
--       partial overlap  merged into your overlapping territories (union),
--                        points = newly covered area only
--       others' ground   existing capture rules (shrink/split/delete theirs)
-- Changes:
--   * sync_room_member_scores(): score = owned area (m²) + re-loop points
-- Leaves complete_room_tracking() and all existing rows untouched.

BEGIN;

-- ── 1. Re-loop log ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.territory_reloops (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  territory_id  UUID NOT NULL REFERENCES public.territories (id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  room_id       UUID NOT NULL REFERENCES public.rooms (id) ON DELETE CASCADE,
  session_id    UUID NOT NULL REFERENCES public.tracking_sessions (id) ON DELETE CASCADE,
  overlap_ratio DOUBLE PRECISION NOT NULL,
  points        INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  scored        BOOLEAN NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_territory_reloops_cap
  ON public.territory_reloops (territory_id, user_id, created_at DESC)
  WHERE scored;
CREATE INDEX IF NOT EXISTS idx_territory_reloops_room_user
  ON public.territory_reloops (room_id, user_id);

ALTER TABLE public.territory_reloops ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (backend) reads/writes this table.

-- ── 2. Path -> territory geometry ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.geoloop_build_territory_geom(
  p_points            JSONB,
  p_buffer_metres     DOUBLE PRECISION,
  p_loop_close_metres DOUBLE PRECISION,
  p_loop_min_metres   DOUBLE PRECISION
)
RETURNS TABLE (geom public.geometry, is_loop BOOLEAN)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_line     public.geometry;
  v_polygon  public.geometry;
  v_interior public.geometry;
  v_loop     BOOLEAN := FALSE;
BEGIN
  SELECT ST_SetSRID(ST_MakeLine(ARRAY(
    SELECT ST_MakePoint((pt->>'lng')::FLOAT, (pt->>'lat')::FLOAT)
    FROM jsonb_array_elements(p_points) AS pt
  )), 4326) INTO v_line;

  -- Ribbon along the walked path
  v_polygon := ST_Buffer(v_line::geography, p_buffer_metres)::geometry;

  -- Closed loop: fill the interior too
  IF ST_NPoints(v_line) >= 4
     AND ST_Distance(ST_StartPoint(v_line)::geography, ST_EndPoint(v_line)::geography) < p_loop_close_metres
     AND ST_Length(v_line::geography) >= p_loop_min_metres
  THEN
    v_interior := ST_BuildArea(ST_AddPoint(v_line, ST_StartPoint(v_line)));
    IF v_interior IS NOT NULL AND NOT ST_IsEmpty(v_interior) THEN
      v_polygon := ST_CollectionExtract(ST_MakeValid(ST_Union(v_polygon, v_interior)), 3);
      v_loop := TRUE;
      IF v_polygon IS NULL OR ST_IsEmpty(v_polygon) THEN
        v_polygon := ST_Buffer(v_line::geography, p_buffer_metres)::geometry;
        v_loop := FALSE;
      END IF;
    END IF;
  END IF;

  v_polygon := ST_CollectionExtract(ST_MakeValid(v_polygon), 3);
  IF v_polygon IS NULL OR ST_IsEmpty(v_polygon) THEN
    RAISE EXCEPTION 'TERRITORY_EMPTY_GEOMETRY';
  END IF;

  geom := ST_Multi(v_polygon);
  is_loop := v_loop;
  RETURN NEXT;
END;
$$;

-- ── 3. Room score = owned area + re-loop points ─────────────────────────────
CREATE OR REPLACE FUNCTION public.sync_room_member_scores(p_room_id UUID, p_user_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE room_members rm
  SET score = COALESCE((
      SELECT ROUND(SUM(t.area_sqm))::INTEGER
      FROM territories t
      WHERE t.room_id = p_room_id AND t.owner_id = rm.user_id
    ), 0)
    + COALESCE((
      SELECT SUM(r.points)::INTEGER
      FROM territory_reloops r
      WHERE r.room_id = p_room_id AND r.user_id = rm.user_id
    ), 0)
  WHERE rm.room_id = p_room_id AND rm.user_id = ANY(p_user_ids);
END;
$$;

-- ── 4. Score one run in one room ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_room_loop(
  p_user_id             UUID,
  p_room_id             UUID,
  p_local_session_id    TEXT,
  p_started_at          TIMESTAMPTZ,
  p_ended_at            TIMESTAMPTZ,
  p_duration_seconds    INTEGER,
  p_distance_metres     NUMERIC,
  p_points              JSONB,
  p_buffer_metres       DOUBLE PRECISION DEFAULT 5,
  p_loop_close_metres   DOUBLE PRECISION DEFAULT 25,
  p_loop_min_metres     DOUBLE PRECISION DEFAULT 100,
  p_reloop_ratio        DOUBLE PRECISION DEFAULT 0.9,
  p_reloop_cap          INTEGER DEFAULT 3,
  p_min_overlap_sqm     DOUBLE PRECISION DEFAULT 50,
  p_min_territory_sqm   DOUBLE PRECISION DEFAULT 25,
  p_cap_timezone        TEXT DEFAULT 'Asia/Kolkata',
  p_now                 TIMESTAMPTZ DEFAULT NULL      -- tests only; NULL = now()
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_session_id     UUID;
  v_geom           public.geometry;
  v_is_loop        BOOLEAN;
  v_area           DOUBLE PRECISION;
  v_outcome        TEXT;
  v_points         INTEGER := 0;
  v_added_sqm      DOUBLE PRECISION := 0;
  v_territory_id   UUID;
  v_own            RECORD;
  v_ratio          DOUBLE PRECISION;
  v_scored_today   INTEGER := 0;
  v_scored         BOOLEAN;
  v_own_ids        UUID[];
  v_own_union      public.geometry;
  v_merged         public.geometry;
  v_victim         RECORD;
  v_intersection   public.geometry;
  v_overlap_sqm    DOUBLE PRECISION;
  v_remainder      public.geometry;
  v_dump           RECORD;
  v_part_area      DOUBLE PRECISION;
  v_first_part     BOOLEAN;
  v_captures       JSONB := '[]'::JSONB;
  v_affected       UUID[] := ARRAY[p_user_id];
  v_score          INTEGER;
  v_now            TIMESTAMPTZ := COALESCE(p_now, NOW());
  v_day_start      TIMESTAMPTZ;
BEGIN
  -- Start of "today" in the cap timezone (raises on an unknown zone name)
  v_day_start := date_trunc('day', v_now AT TIME ZONE p_cap_timezone) AT TIME ZONE p_cap_timezone;

  IF NOT EXISTS (SELECT 1 FROM room_members WHERE room_id = p_room_id AND user_id = p_user_id) THEN
    RAISE EXCEPTION 'NOT_ROOM_MEMBER';
  END IF;
  IF p_points IS NULL OR jsonb_array_length(p_points) < 2 THEN
    RAISE EXCEPTION 'INSUFFICIENT_POINTS';
  END IF;

  -- Idempotent on local_session_id (unique index): a retry is a no-op
  BEGIN
    INSERT INTO tracking_sessions (
      user_id, local_session_id, distance_metres, duration_seconds,
      started_at, ended_at, points, room_id
    ) VALUES (
      p_user_id, p_local_session_id, p_distance_metres, p_duration_seconds,
      p_started_at, p_ended_at, p_points, p_room_id
    ) RETURNING id INTO v_session_id;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO v_session_id FROM tracking_sessions WHERE local_session_id = p_local_session_id;
    RETURN jsonb_build_object('alreadySaved', true, 'sessionId', v_session_id);
  END;

  SELECT g.geom, g.is_loop INTO v_geom, v_is_loop
  FROM geoloop_build_territory_geom(p_points, p_buffer_metres, p_loop_close_metres, p_loop_min_metres) g;
  v_area := ST_Area(v_geom::geography);

  -- Re-loop: closed loop mostly inside ONE of your territories in this room
  IF v_is_loop THEN
    SELECT t.id, t.geometry,
           ST_Area(ST_Intersection(t.geometry, v_geom)::geography) / NULLIF(v_area, 0) AS ratio
    INTO v_own
    FROM territories t
    WHERE t.room_id = p_room_id AND t.owner_id = p_user_id AND ST_Intersects(t.geometry, v_geom)
    ORDER BY ratio DESC NULLS LAST
    LIMIT 1;

    IF FOUND AND v_own.ratio >= p_reloop_ratio THEN
      v_ratio := v_own.ratio;
      v_territory_id := v_own.id;

      -- Serialise concurrent re-loops of the same territory for the cap check
      PERFORM 1 FROM territories WHERE id = v_territory_id FOR UPDATE;
      UPDATE territories SET capture_count = capture_count + 1 WHERE id = v_territory_id;

      SELECT COUNT(*) INTO v_scored_today
      FROM territory_reloops
      WHERE territory_id = v_territory_id AND user_id = p_user_id AND scored
        AND created_at >= v_day_start AND created_at <= v_now;

      v_scored := v_scored_today < p_reloop_cap;
      v_points := CASE WHEN v_scored THEN ROUND(v_area)::INTEGER ELSE 0 END;

      INSERT INTO territory_reloops (territory_id, user_id, room_id, session_id, overlap_ratio, points, scored, created_at)
      VALUES (v_territory_id, p_user_id, p_room_id, v_session_id, v_ratio, v_points, v_scored, v_now);

      v_outcome := CASE WHEN v_scored THEN 'reloop' ELSE 'reloop_capped' END;
      IF v_scored THEN v_scored_today := v_scored_today + 1; END IF;
    END IF;
  END IF;

  -- Not a re-loop: new territory, or grow your overlapping territories
  IF v_outcome IS NULL THEN
    SELECT ARRAY_AGG(t.id ORDER BY t.area_sqm DESC), ST_Union(t.geometry)
    INTO v_own_ids, v_own_union
    FROM territories t
    WHERE t.room_id = p_room_id AND t.owner_id = p_user_id AND ST_Intersects(t.geometry, v_geom);

    IF v_own_ids IS NULL THEN
      INSERT INTO territories (owner_id, session_id, geometry, area_sqm, room_id)
      VALUES (p_user_id, v_session_id, v_geom, v_area, p_room_id)
      RETURNING id INTO v_territory_id;
      v_added_sqm := v_area;
      v_outcome := 'first';
    ELSE
      v_added_sqm := COALESCE(ST_Area(ST_CollectionExtract(
        ST_MakeValid(ST_Difference(v_geom, v_own_union)), 3)::geography), 0);
      v_merged := ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Union(v_own_union, v_geom)), 3));

      -- Keep the largest overlapping territory, fold the others into it
      v_territory_id := v_own_ids[1];
      UPDATE territories
      SET geometry = v_merged, area_sqm = ST_Area(v_merged::geography)
      WHERE id = v_territory_id;
      IF array_length(v_own_ids, 1) > 1 THEN
        UPDATE territory_reloops SET territory_id = v_territory_id WHERE territory_id = ANY(v_own_ids[2:]);
        DELETE FROM territories WHERE id = ANY(v_own_ids[2:]);
      END IF;
      v_outcome := 'expand';
    END IF;
    v_points := ROUND(v_added_sqm)::INTEGER;
  END IF;

  -- Capture other users' ground under the new path (same rules as complete_room_tracking)
  FOR v_victim IN
    SELECT t.id, t.owner_id, t.session_id, t.geometry, t.area_sqm
    FROM territories t
    WHERE t.room_id = p_room_id AND t.owner_id <> p_user_id AND ST_Intersects(t.geometry, v_geom)
    FOR UPDATE
  LOOP
    v_intersection := ST_Intersection(v_victim.geometry, v_geom);
    v_overlap_sqm := ST_Area(v_intersection::geography);
    CONTINUE WHEN v_overlap_sqm < p_min_overlap_sqm;

    v_remainder := ST_CollectionExtract(ST_MakeValid(ST_Difference(v_victim.geometry, v_intersection)), 3);
    IF v_remainder IS NULL OR ST_IsEmpty(v_remainder) THEN
      v_victim.area_sqm := 0;
      v_victim.geometry := NULL;
    ELSE
      UPDATE territories
      SET geometry = ST_Multi(v_remainder), area_sqm = ST_Area(v_remainder::geography)
      WHERE id = v_victim.id
      RETURNING area_sqm, geometry INTO v_victim.area_sqm, v_victim.geometry;
    END IF;

    INSERT INTO territory_ownership_log (territory_id, prev_owner_id, new_owner_id, session_id)
    VALUES (v_victim.id, v_victim.owner_id, p_user_id, v_session_id);

    v_captures := v_captures || jsonb_build_object(
      'territory_id', v_victim.id, 'prev_owner_id', v_victim.owner_id, 'overlap_sqm', v_overlap_sqm);
    IF NOT v_victim.owner_id = ANY(v_affected) THEN
      v_affected := array_append(v_affected, v_victim.owner_id);
    END IF;

    IF v_victim.geometry IS NULL OR v_victim.area_sqm < p_min_territory_sqm THEN
      DELETE FROM territories WHERE id = v_victim.id;
    ELSIF ST_NumGeometries(v_victim.geometry) > 1 THEN
      v_first_part := TRUE;
      FOR v_dump IN SELECT (ST_Dump(v_victim.geometry)).geom AS geom LOOP
        v_part_area := ST_Area(v_dump.geom::geography);
        CONTINUE WHEN v_part_area < p_min_territory_sqm;
        IF v_first_part THEN
          UPDATE territories SET geometry = ST_Multi(v_dump.geom), area_sqm = v_part_area WHERE id = v_victim.id;
          v_first_part := FALSE;
        ELSE
          INSERT INTO territories (owner_id, session_id, geometry, area_sqm, room_id)
          VALUES (v_victim.owner_id, v_victim.session_id, ST_Multi(v_dump.geom), v_part_area, p_room_id);
        END IF;
      END LOOP;
      IF v_first_part THEN DELETE FROM territories WHERE id = v_victim.id; END IF;
    END IF;
  END LOOP;

  PERFORM sync_room_member_scores(p_room_id, v_affected);
  SELECT score INTO v_score FROM room_members WHERE room_id = p_room_id AND user_id = p_user_id;

  RETURN jsonb_build_object(
    'alreadySaved', false,
    'sessionId', v_session_id,
    'outcome', v_outcome,
    'isLoop', v_is_loop,
    'territoryId', v_territory_id,
    'loopAreaSqm', ROUND(v_area::NUMERIC, 1),
    'newAreaSqm', ROUND(v_added_sqm::NUMERIC, 1),
    'pointsEarned', v_points,
    'reloopsScoredToday', CASE WHEN v_outcome IN ('reloop', 'reloop_capped') THEN v_scored_today END,
    'reloopDailyCap', p_reloop_cap,
    'reloopCapTimezone', p_cap_timezone,
    'captures', v_captures,
    'roomScore', COALESCE(v_score, 0)
  );
END;
$$;

COMMIT;
