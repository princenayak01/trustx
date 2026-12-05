-- TrustX security schema migration.
-- Apply once through the deployment/migration process; never from an API request.
BEGIN;

DO $$ BEGIN
  CREATE TYPE screening_status AS ENUM ('QUEUED','PROCESSING','COMPLETED','FAILED','MANUAL_REVIEW');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE risk_level AS ENUM ('LOW','MEDIUM','HIGH','CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS trustx_auth_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name varchar(160) NOT NULL,
  email varchar(320) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role varchar(30) NOT NULL DEFAULT 'USER',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trustx_auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES trustx_auth_users(id) ON DELETE CASCADE,
  token_hash varchar(128) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trustx_auth_sessions_expiry_idx ON trustx_auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  original_filename varchar(255) NOT NULL,
  stored_filename varchar(255) NOT NULL,
  mime_type varchar(100) NOT NULL,
  file_size integer NOT NULL,
  document_type varchar(80) NOT NULL,
  file_hash varchar(128) NOT NULL,
  storage_key text NOT NULL,
  status varchar(40) NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS screenings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL,
  requested_by uuid NOT NULL,
  risk_score real,
  risk_level risk_level,
  status screening_status NOT NULL DEFAULT 'QUEUED',
  model_version varchar(80) NOT NULL DEFAULT 'trustx-risk-model-v1.0',
  processing_started_at timestamptz,
  processing_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ocr_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  screening_id uuid NOT NULL,
  ocr_engine varchar(80) NOT NULL,
  confidence real NOT NULL,
  extracted_fields jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS forensic_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  screening_id uuid NOT NULL,
  tampering_probability real NOT NULL,
  compression_anomaly real NOT NULL,
  copy_move_probability real NOT NULL,
  noise_inconsistency real NOT NULL,
  metadata_anomaly real NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS validation_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  screening_id uuid NOT NULL,
  format_score real NOT NULL,
  structure_score real NOT NULL,
  field_consistency_score real NOT NULL,
  qr_consistency_score real NOT NULL,
  date_consistency_score real NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS risk_factors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  screening_id uuid NOT NULL,
  factor_type varchar(80) NOT NULL,
  severity varchar(30) NOT NULL,
  score real NOT NULL,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  screening_id uuid NOT NULL,
  reviewer_id uuid NOT NULL,
  decision varchar(40) NOT NULL,
  priority varchar(30) NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  action varchar(80) NOT NULL,
  resource_type varchar(80) NOT NULL,
  resource_id varchar(120),
  ip_hash varchar(128),
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS documents_owner_created_idx ON documents(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS screenings_requester_created_idx ON screenings(requested_by, created_at DESC);
CREATE INDEX IF NOT EXISTS screenings_document_idx ON screenings(document_id);
CREATE INDEX IF NOT EXISTS reviews_screening_created_idx ON reviews(screening_id, created_at DESC);

COMMIT;
