-- One-time conversion for databases created by the previous migration runner.
-- Existing schema and bookmark data stay in place.
DO $$
BEGIN
  IF to_regclass('schema_migrations') IS NULL THEN
    RETURN;
  END IF;
  LOCK TABLE schema_migrations IN ACCESS EXCLUSIVE MODE;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'schema_migrations'::regclass AND attname = 'name' AND NOT attisdropped
  ) THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM schema_migrations WHERE name !~ '^[0-9]+_.*\.sql$') THEN
    RAISE EXCEPTION 'Unrecognized legacy migration names';
  END IF;
  ALTER TABLE schema_migrations RENAME COLUMN name TO version;
  UPDATE schema_migrations SET version = split_part(version, '_', 1);
END $$;
