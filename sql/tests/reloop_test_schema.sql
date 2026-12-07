-- Minimal copy of the live room-territory schema, for testing
-- migration_reloop_v1.sql against a throwaway local PostGIS (see
-- tools/test-territory.mjs). Never run this against Supabase.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE profiles (id UUID PRIMARY KEY, username TEXT);

CREATE TABLE rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL, name TEXT NOT NULL,
  creator_id UUID NOT NULL REFERENCES profiles (id),
  max_members INTEGER NOT NULL DEFAULT 20,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE room_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms (id),
  user_id UUID NOT NULL REFERENCES profiles (id),
  score INTEGER NOT NULL DEFAULT 0,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tracking_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles (id),
  local_session_id TEXT,
  distance_metres NUMERIC NOT NULL,
  duration_seconds INTEGER NOT NULL,
  started_at TIMESTAMPTZ, ended_at TIMESTAMPTZ,
  points JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  room_id UUID NOT NULL REFERENCES rooms (id)
);
CREATE UNIQUE INDEX tracking_sessions_local_session_id_key
  ON tracking_sessions (local_session_id) WHERE local_session_id IS NOT NULL;

CREATE TABLE territories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES profiles (id),
  session_id UUID NOT NULL REFERENCES tracking_sessions (id),
  geometry geometry(MultiPolygon, 4326) NOT NULL,
  area_sqm DOUBLE PRECISION NOT NULL,
  capture_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB,
  room_id UUID NOT NULL REFERENCES rooms (id)
);
CREATE INDEX idx_territories_geometry ON territories USING gist (geometry);

CREATE TABLE territory_ownership_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  territory_id UUID, prev_owner_id UUID, new_owner_id UUID, session_id UUID,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
