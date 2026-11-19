-- migrate:up
ALTER TABLE bookmark_versions ADD COLUMN capture_owner_id uuid;
UPDATE bookmark_versions AS v SET capture_owner_id = b.owner_id
  FROM bookmarks AS b WHERE b.id = v.bookmark_id;
ALTER TABLE bookmark_versions ALTER COLUMN capture_owner_id SET NOT NULL,
  DROP CONSTRAINT bookmark_versions_bookmark_id_fkey,
  ADD FOREIGN KEY (bookmark_id, capture_owner_id) REFERENCES bookmarks (id, owner_id) ON DELETE CASCADE;

CREATE TABLE capture_storage (
  owner_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  bytes bigint NOT NULL DEFAULT 0 CHECK (bytes >= 0)
);

CREATE FUNCTION capture_version_bytes(v bookmark_versions) RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT octet_length((v).title)::bigint
    + coalesce(octet_length((v).byline), 0)
    + coalesce(octet_length((v).article_html), 0)
    + coalesce(octet_length((v).original_html), 0)
    + coalesce(octet_length((v).article_text), 0)
    + coalesce(octet_length((v).metadata::text), 0)
    + coalesce(octet_length((v).reader_images::text), 0)
$$;

INSERT INTO capture_storage (owner_id, bytes)
SELECT u.id, coalesce(sum(capture_version_bytes(v)) FILTER (WHERE v.bookmark_id IS NOT NULL), 0)
FROM app_users AS u LEFT JOIN bookmark_versions AS v ON v.capture_owner_id = u.id
GROUP BY u.id;

CREATE FUNCTION initialize_capture_storage() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.capture_storage (owner_id) VALUES (NEW.id);
  RETURN NULL;
END;
$$;
CREATE TRIGGER initialize_capture_storage AFTER INSERT ON app_users
  FOR EACH ROW EXECUTE FUNCTION initialize_capture_storage();

CREATE FUNCTION account_capture_storage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  account_id uuid;
  delta bigint;
  bytes_after bigint;
BEGIN
  IF TG_WHEN = 'BEFORE' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.capture_owner_id := (SELECT owner_id FROM public.bookmarks WHERE id = NEW.bookmark_id);
    ELSIF NEW.bookmark_id IS DISTINCT FROM OLD.bookmark_id OR
        NEW.capture_owner_id IS DISTINCT FROM OLD.capture_owner_id THEN
      RAISE EXCEPTION 'Cannot transfer a saved article version';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    account_id := OLD.capture_owner_id;
    delta := -public.capture_version_bytes(OLD);
  ELSIF TG_OP = 'UPDATE' THEN
    account_id := NEW.capture_owner_id;
    delta := public.capture_version_bytes(NEW) - public.capture_version_bytes(OLD);
  ELSE
    account_id := NEW.capture_owner_id;
    delta := public.capture_version_bytes(NEW);
  END IF;

  IF delta <> 0 THEN
    UPDATE public.capture_storage SET bytes = bytes + delta WHERE owner_id = account_id
      RETURNING bytes INTO bytes_after;
    IF delta > 0 AND bytes_after > 268435456 AND EXISTS (
      SELECT FROM public.app_users WHERE id = account_id AND role = 'member'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P1002', MESSAGE = 'Saved article storage limit reached';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION account_capture_storage() FROM PUBLIC;
CREATE TRIGGER identify_capture_owner BEFORE INSERT OR UPDATE ON bookmark_versions
  FOR EACH ROW EXECUTE FUNCTION account_capture_storage();
CREATE TRIGGER account_capture_storage AFTER INSERT OR UPDATE OR DELETE ON bookmark_versions
  FOR EACH ROW EXECUTE FUNCTION account_capture_storage();

-- migrate:down
DROP TRIGGER account_capture_storage ON bookmark_versions;
DROP TRIGGER identify_capture_owner ON bookmark_versions;
DROP TRIGGER initialize_capture_storage ON app_users;
DROP FUNCTION account_capture_storage(), initialize_capture_storage(), capture_version_bytes(bookmark_versions);
DROP TABLE capture_storage;
ALTER TABLE bookmark_versions DROP COLUMN capture_owner_id,
  ADD FOREIGN KEY (bookmark_id) REFERENCES bookmarks(id) ON DELETE CASCADE;
