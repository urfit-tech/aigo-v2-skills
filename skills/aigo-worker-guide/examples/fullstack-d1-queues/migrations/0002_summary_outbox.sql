ALTER TABLE tasks ADD COLUMN request_key TEXT;
ALTER TABLE tasks ADD COLUMN summary_pending INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX idx_tasks_request_key ON tasks (request_key);
CREATE INDEX idx_tasks_summary_pending ON tasks (created_at) WHERE summary_pending = 1;
