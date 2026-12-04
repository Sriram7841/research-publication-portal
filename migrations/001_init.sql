-- Research Publication Portal: initial schema
-- Compatible with PostgreSQL 13+ and Supabase.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------
-- Administrators
-- ---------------------------------------------------------------
CREATE TABLE admin_users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT,
  password_hash TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

-- ---------------------------------------------------------------
-- Upload batches (one per uploaded Excel/CSV file)
-- ---------------------------------------------------------------
CREATE TABLE upload_batches (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  original_file_name TEXT NOT NULL,
  file_ext           TEXT NOT NULL CHECK (file_ext IN ('xlsx','xls','csv')),
  file_size          INTEGER NOT NULL,
  file_sha256        TEXT NOT NULL,
  file_data          BYTEA NOT NULL,              -- original bytes, kept unmodified
  upload_date        TIMESTAMPTZ NOT NULL DEFAULT now(),
  uploaded_by        INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  import_status      TEXT NOT NULL DEFAULT 'uploaded'
                     CHECK (import_status IN ('uploaded','inspected','imported','imported_with_issues','failed')),
  workbook_meta      JSONB,                       -- sheets, header rows, headers
  parsed_rows        JSONB,                       -- extracted cell values + hyperlinks per sheet
  column_mapping     JSONB,                       -- {sheetName: {colIndex: fieldKey}}
  batch_defaults     JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_records      INTEGER NOT NULL DEFAULT 0,
  imported_records   INTEGER NOT NULL DEFAULT 0,  -- new canonical publications created
  linked_records     INTEGER NOT NULL DEFAULT 0,  -- auto-linked to an existing publication
  duplicate_records  INTEGER NOT NULL DEFAULT 0,  -- flagged for duplicate review
  failed_records     INTEGER NOT NULL DEFAULT 0,
  error_message      TEXT,
  imported_at        TIMESTAMPTZ
);
CREATE INDEX upload_batches_sha_idx ON upload_batches(file_sha256);

-- ---------------------------------------------------------------
-- Canonical publications
-- ---------------------------------------------------------------
CREATE SEQUENCE article_number_seq START 1;

CREATE TABLE publications (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id         TEXT NOT NULL UNIQUE,         -- permanent internal identifier
  title              TEXT NOT NULL,
  normalized_title   TEXT NOT NULL,
  authors            JSONB NOT NULL DEFAULT '[]'::jsonb,  -- [{"name":..., "order":1}] public names only
  department         TEXT,
  academic_year      TEXT,
  guide_name         TEXT,
  affiliation        TEXT,
  journal_name       TEXT,
  journal_issn       TEXT,
  volume             TEXT,
  issue              TEXT,
  publication_month  TEXT,
  publication_year   INTEGER,
  page_range         TEXT,
  abstract           TEXT,
  keywords           TEXT[] NOT NULL DEFAULT '{}',
  doi                TEXT,
  doi_url            TEXT,                         -- doi.org link or Zenodo record page
  original_pdf_url   TEXT,                         -- publisher-hosted PDF (never rewritten)
  article_slug       TEXT UNIQUE,                  -- assigned on first publication, then frozen
  landing_page_path  TEXT UNIQUE,                  -- /papers/<slug>
  publication_status TEXT NOT NULL DEFAULT 'pending'
                     CHECK (publication_status IN ('pending','published','withdrawn','merged')),
  merged_into_id     UUID REFERENCES publications(id) ON DELETE SET NULL,
  published_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX publications_status_idx ON publications(publication_status);
CREATE INDEX publications_norm_title_idx ON publications(normalized_title);
CREATE INDEX publications_pdf_idx ON publications(original_pdf_url);
CREATE UNIQUE INDEX publications_doi_unique ON publications(lower(doi))
  WHERE doi IS NOT NULL AND publication_status <> 'merged';
CREATE INDEX publications_department_idx ON publications(department);
CREATE INDEX publications_year_idx ON publications(academic_year);

-- Article IDs and URLs are permanent: block any change once assigned.
CREATE OR REPLACE FUNCTION protect_permanent_identifiers() RETURNS trigger AS $$
BEGIN
  IF NEW.article_id IS DISTINCT FROM OLD.article_id THEN
    RAISE EXCEPTION 'article_id is permanent and cannot be changed';
  END IF;
  IF OLD.article_slug IS NOT NULL AND NEW.article_slug IS DISTINCT FROM OLD.article_slug THEN
    RAISE EXCEPTION 'article_slug is permanent and cannot be changed';
  END IF;
  IF OLD.landing_page_path IS NOT NULL AND NEW.landing_page_path IS DISTINCT FROM OLD.landing_page_path THEN
    RAISE EXCEPTION 'landing_page_path is permanent and cannot be changed';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER publications_protect_ids
  BEFORE UPDATE ON publications
  FOR EACH ROW EXECUTE FUNCTION protect_permanent_identifiers();

-- Published (or once-published) pages may never be hard-deleted: their URL must keep resolving.
CREATE OR REPLACE FUNCTION protect_published_delete() RETURNS trigger AS $$
BEGIN
  IF OLD.article_slug IS NOT NULL THEN
    RAISE EXCEPTION 'publication % has a permanent URL and cannot be deleted; withdraw or merge it instead', OLD.article_id;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER publications_protect_delete
  BEFORE DELETE ON publications
  FOR EACH ROW EXECUTE FUNCTION protect_published_delete();

-- ---------------------------------------------------------------
-- Source records: every original Excel row, linked to its publication
-- ---------------------------------------------------------------
CREATE TABLE source_records (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_batch_id     UUID NOT NULL REFERENCES upload_batches(id) ON DELETE CASCADE,
  sheet_name          TEXT NOT NULL,
  row_number          INTEGER NOT NULL,             -- 1-based worksheet row
  raw_data            JSONB NOT NULL,               -- original cells keyed by header (PRIVATE)
  mapped_data         JSONB NOT NULL,               -- normalised public metadata extracted from the row
  private_data        JSONB NOT NULL DEFAULT '{}'::jsonb, -- HT numbers, e-mails (PRIVATE)
  original_paper_link TEXT,                         -- exactly as in the file
  publication_id      UUID REFERENCES publications(id) ON DELETE SET NULL,
  match_type          TEXT NOT NULL
                      CHECK (match_type IN ('new','doi_match','exact_match','merged','kept_separate','ignored','pending_review','failed')),
  validation_errors   JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (upload_batch_id, sheet_name, row_number)
);
CREATE INDEX source_records_pub_idx ON source_records(publication_id);
CREATE INDEX source_records_batch_idx ON source_records(upload_batch_id);

-- ---------------------------------------------------------------
-- Duplicate review queue
-- ---------------------------------------------------------------
CREATE TABLE duplicate_candidates (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_record_id        UUID NOT NULL REFERENCES source_records(id) ON DELETE CASCADE,
  existing_publication_id UUID NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  reasons                 JSONB NOT NULL DEFAULT '[]'::jsonb,
  score                   NUMERIC(5,2) NOT NULL DEFAULT 0,
  status                  TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','review_later','merged','kept_separate','ignored','superseded')),
  resolved_by             INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  resolved_at             TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_record_id, existing_publication_id)
);
CREATE INDEX duplicate_candidates_status_idx ON duplicate_candidates(status);

-- ---------------------------------------------------------------
-- Column aliases learned from administrator corrections
-- ---------------------------------------------------------------
CREATE TABLE column_aliases (
  id          SERIAL PRIMARY KEY,
  alias       TEXT NOT NULL UNIQUE,  -- normalised header text
  field_key   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  admin_id    INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  details     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------
-- Public, privacy-safe view. The public site reads ONLY from this view.
-- ---------------------------------------------------------------
CREATE VIEW public_publications AS
SELECT id, article_id, title, authors, department, academic_year, guide_name, affiliation,
       journal_name, journal_issn, volume, issue, publication_month, publication_year,
       page_range, abstract, keywords, doi, doi_url, original_pdf_url,
       article_slug, landing_page_path, published_at, updated_at
FROM publications
WHERE publication_status = 'published' AND article_slug IS NOT NULL;

-- Supabase: deny anonymous API access to raw tables (the app connects as a privileged role).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE upload_batches ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE publications ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE source_records ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE duplicate_candidates ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE column_aliases ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
  END IF;
END $$;
