-- migrate:up
CREATE FUNCTION enforce_member_bookmark_cap() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  library_id uuid;
  bookmark_count bigint;
BEGIN
  FOR library_id IN SELECT DISTINCT owner_id FROM new_bookmarks ORDER BY owner_id
  LOOP
    -- Serialize member inserts while remaining compatible with FK key-share locks.
    PERFORM FROM public.app_users
      WHERE id = library_id AND role = 'member' FOR NO KEY UPDATE;
    IF FOUND THEN
      SELECT count(*) INTO bookmark_count
      FROM public.bookmarks
      WHERE owner_id = library_id
        AND (trashed_at IS NULL OR trashed_at > now() - interval '24 hours');
      IF bookmark_count > 10000 THEN
        RAISE EXCEPTION USING ERRCODE = 'P1001', MESSAGE = 'Bookmark limit reached';
      END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER enforce_member_bookmark_cap
AFTER INSERT ON bookmarks
REFERENCING NEW TABLE AS new_bookmarks
FOR EACH STATEMENT EXECUTE FUNCTION enforce_member_bookmark_cap();

-- migrate:down
DROP TRIGGER enforce_member_bookmark_cap ON bookmarks;
DROP FUNCTION enforce_member_bookmark_cap();
