-- migrate:up
ALTER TABLE saved_searches DROP CONSTRAINT saved_searches_path_check,
  ADD CONSTRAINT saved_searches_path_check CHECK (
    char_length(path) <= 8000 AND (
      path LIKE '/?%' OR path LIKE '/library?%'
      OR path = '/read-later' OR path LIKE '/read-later?%'
      OR path = '/starred' OR path LIKE '/starred?%'
    )
  );

-- migrate:down
UPDATE saved_searches
SET path = CASE split_part(path, '?', 1)
  WHEN '/library' THEN '/' || substring(path FROM length('/library') + 1)
  WHEN '/read-later' THEN '/?view=queue' || replace(substring(path FROM length('/read-later') + 1 FOR 1), '?', '&')
    || substring(path FROM length('/read-later') + 2)
  WHEN '/starred' THEN '/?view=starred' || replace(substring(path FROM length('/starred') + 1 FOR 1), '?', '&')
    || substring(path FROM length('/starred') + 2)
END
WHERE split_part(path, '?', 1) IN ('/library', '/read-later', '/starred');
ALTER TABLE saved_searches DROP CONSTRAINT saved_searches_path_check,
  ADD CONSTRAINT saved_searches_path_check CHECK (path LIKE '/?%' AND char_length(path) <= 8000);
