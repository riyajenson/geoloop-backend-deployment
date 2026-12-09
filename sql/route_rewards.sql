CREATE TABLE IF NOT EXISTS public.route_reward_claims (
  session_id UUID PRIMARY KEY REFERENCES public.route_sessions (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  xp_earned INTEGER NOT NULL CHECK (xp_earned >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.increment_user_energy(
  target_user_id UUID,
  energy_increment INTEGER
)
RETURNS public.user_stats
LANGUAGE plpgsql
AS $$
DECLARE
  updated_stats public.user_stats;
BEGIN
  UPDATE public.user_stats
  SET energy = LEAST(100, energy + energy_increment),
      updated_at = NOW()
  WHERE user_id = target_user_id
  RETURNING * INTO updated_stats;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User stats not found';
  END IF;

  RETURN updated_stats;
END;
$$;

CREATE OR REPLACE FUNCTION public.award_route_rewards(target_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  route_user_id UUID;
  territory_area NUMERIC;
  territory_is_valid BOOLEAN;
  earned_xp INTEGER;
  resulting_level INTEGER;
BEGIN
  SELECT user_id
  INTO route_user_id
  FROM public.route_sessions
  WHERE id = target_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Route session not found';
  END IF;

  PERFORM 1
  FROM public.route_reward_claims
  WHERE session_id = target_session_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'xp_earned', 0,
      'room_points', 0,
      'awarded', FALSE
    );
  END IF;

  SELECT area_sqm, is_valid_loop
  INTO territory_area, territory_is_valid
  FROM public.territories
  WHERE session_id = target_session_id
    AND owner_id = route_user_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND OR NOT territory_is_valid THEN
    RETURN jsonb_build_object(
      'xp_earned', 0,
      'room_points', 0,
      'awarded', FALSE
    );
  END IF;

  earned_xp := LEAST(FLOOR(territory_area / 20), 500)::INTEGER;

  INSERT INTO public.route_reward_claims (session_id, user_id, xp_earned)
  VALUES (target_session_id, route_user_id, earned_xp);

  UPDATE public.profiles
  SET xp = xp + earned_xp,
      level = FLOOR((xp + earned_xp)::NUMERIC / 100)::INTEGER + 1
  WHERE id = route_user_id
  RETURNING level INTO resulting_level;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Route owner profile not found';
  END IF;

  UPDATE public.room_members
  SET score = score + earned_xp
  WHERE user_id = route_user_id;

  RETURN jsonb_build_object(
    'xp_earned', earned_xp,
    'room_points', earned_xp,
    'level', resulting_level,
    'awarded', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.increment_user_energy(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.award_route_rewards(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_user_energy(UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.award_route_rewards(UUID) TO service_role;
