-- migrate:up
CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  disabled_at timestamptz
);

INSERT INTO app_users (id, name, role)
VALUES ('00000000-0000-4000-8000-000000000001', 'Owner', 'admin');

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bookmarkable_library') THEN
    CREATE ROLE bookmarkable_library NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
  IF NOT pg_has_role(current_user, 'bookmarkable_library', 'SET') THEN
    EXECUTE format('GRANT bookmarkable_library TO %I', current_user);
  END IF;
END $$;

CREATE FUNCTION library_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('bookmarkable.user_id', true), '')::uuid;
$$;

ALTER TABLE bookmarks ADD COLUMN owner_id uuid REFERENCES app_users(id);
UPDATE bookmarks SET owner_id = '00000000-0000-4000-8000-000000000001';
ALTER TABLE bookmarks ALTER COLUMN owner_id SET NOT NULL, ALTER COLUMN owner_id SET DEFAULT library_user_id(),
  DROP CONSTRAINT bookmarks_url_digest_key, ADD UNIQUE (owner_id, url_digest);
CREATE INDEX bookmarks_owner_saved_idx ON bookmarks (owner_id, saved_at DESC, id);

ALTER TABLE saved_searches ADD COLUMN owner_id uuid REFERENCES app_users(id);
UPDATE saved_searches SET owner_id = '00000000-0000-4000-8000-000000000001';
ALTER TABLE saved_searches ALTER COLUMN owner_id SET NOT NULL, ALTER COLUMN owner_id SET DEFAULT library_user_id();
DROP INDEX saved_searches_name_idx;
CREATE UNIQUE INDEX saved_searches_name_idx ON saved_searches (owner_id, lower(name));

ALTER TABLE import_capture_control DROP COLUMN singleton, ADD COLUMN owner_id uuid
  PRIMARY KEY DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES app_users(id);
ALTER TABLE import_capture_control ALTER COLUMN owner_id SET DEFAULT library_user_id();

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['bookmarks', 'saved_searches', 'import_capture_control'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('CREATE POLICY private_library ON %I TO bookmarkable_library USING (owner_id = library_user_id())', relation);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO bookmarkable_library', relation);
  END LOOP;
  FOREACH relation IN ARRAY ARRAY['bookmark_versions', 'bookmark_highlights', 'reading_progress', 'jobs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format(
      'CREATE POLICY private_library ON %I TO bookmarkable_library USING (EXISTS (SELECT FROM bookmarks WHERE id = bookmark_id))',
      relation
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO bookmarkable_library', relation);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION notify_bookmark_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE owner uuid;
BEGIN
  IF TG_TABLE_NAME = 'bookmark_highlights' THEN
    SELECT owner_id INTO owner FROM bookmarks WHERE id = coalesce(NEW.bookmark_id, OLD.bookmark_id);
  ELSE
    owner := coalesce(NEW.owner_id, OLD.owner_id);
  END IF;
  IF owner IS NOT NULL THEN
    PERFORM pg_notify('bookmark_changes', owner::text);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER highlight_change ON bookmark_highlights;
CREATE TRIGGER highlight_change AFTER INSERT OR UPDATE OR DELETE ON bookmark_highlights
FOR EACH ROW EXECUTE FUNCTION notify_bookmark_change();

-- migrate:down
DO $$ BEGIN
  RAISE EXCEPTION 'Reverting private libraries can expose user data. Restore a pre-migration backup instead.';
END $$;
