-- migrate:up
CREATE TABLE import_capture_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  paused boolean NOT NULL DEFAULT false
);

INSERT INTO import_capture_control DEFAULT VALUES;

CREATE TRIGGER import_capture_control_change
AFTER UPDATE ON import_capture_control
FOR EACH ROW EXECUTE FUNCTION notify_bookmark_change();

-- migrate:down
DROP TABLE import_capture_control;
