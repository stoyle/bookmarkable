-- migrate:up
CREATE TABLE bookmark_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bookmark_id uuid NOT NULL,
  owner_id uuid NOT NULL DEFAULT library_user_id(),
  source_url text NOT NULL CHECK (source_url ~ '^https?://'),
  passages jsonb NOT NULL CHECK (jsonb_typeof(passages) = 'array'),
  published_at timestamptz,
  FOREIGN KEY (bookmark_id, owner_id) REFERENCES bookmarks (id, owner_id) ON DELETE CASCADE
);
CREATE INDEX bookmark_shares_by_bookmark ON bookmark_shares (bookmark_id, owner_id);
CREATE INDEX bookmark_shares_by_owner ON bookmark_shares (owner_id);
CREATE UNIQUE INDEX bookmark_share_one_draft ON bookmark_shares (bookmark_id)
  WHERE published_at IS NULL;

ALTER TABLE bookmark_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_library ON bookmark_shares TO bookmarkable_library
  USING (owner_id = library_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON bookmark_shares TO bookmarkable_library;

-- Lock account, bookmark, and draft in that order so suspension, Trash, and
-- publication cannot race to leave an accessible link behind.
CREATE FUNCTION publish_bookmark_share(target_bookmark uuid, draft uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH active_owner AS MATERIALIZED (
    SELECT id FROM public.app_users
    WHERE id = public.library_user_id() AND disabled_at IS NULL FOR SHARE
  ), active_bookmark AS MATERIALIZED (
    SELECT b.id, b.owner_id
    FROM public.bookmarks AS b JOIN active_owner AS u ON b.owner_id = u.id
    WHERE b.id = target_bookmark AND b.trashed_at IS NULL FOR SHARE OF b
  ), published AS (
    UPDATE public.bookmark_shares AS s SET published_at = now()
    FROM active_bookmark AS b
    WHERE s.id = draft AND s.bookmark_id = b.id AND s.owner_id = b.owner_id
      AND s.published_at IS NULL
    RETURNING s.id
  )
  SELECT EXISTS (SELECT FROM published);
$$;
REVOKE ALL ON FUNCTION publish_bookmark_share(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION publish_bookmark_share(uuid, uuid) TO bookmarkable_library;

CREATE FUNCTION revoke_trashed_bookmark_shares() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.bookmark_shares WHERE bookmark_id = NEW.id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER revoke_trashed_bookmark_shares AFTER UPDATE OF trashed_at ON bookmarks
  FOR EACH ROW WHEN (OLD.trashed_at IS NULL AND NEW.trashed_at IS NOT NULL)
  EXECUTE FUNCTION revoke_trashed_bookmark_shares();

CREATE FUNCTION revoke_suspended_member_shares() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.bookmark_shares WHERE owner_id = NEW.id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER revoke_suspended_member_shares AFTER UPDATE OF disabled_at ON app_users
  FOR EACH ROW WHEN (OLD.disabled_at IS NULL AND NEW.disabled_at IS NOT NULL)
  EXECUTE FUNCTION revoke_suspended_member_shares();

-- migrate:down
DROP TRIGGER revoke_suspended_member_shares ON app_users;
DROP TRIGGER revoke_trashed_bookmark_shares ON bookmarks;
DROP FUNCTION revoke_suspended_member_shares(), revoke_trashed_bookmark_shares(),
  publish_bookmark_share(uuid, uuid);
DROP TABLE bookmark_shares;
