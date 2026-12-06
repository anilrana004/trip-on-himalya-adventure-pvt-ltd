-- Manager-assigned work on the existing tasks table (no second store):
--   * a human title, priority, who assigned it, who finished it, and outcome notes
--   * assignment_id groups one task fanned out to the whole sales team
-- Plus indexes that make the team board / activity ledger cheap on a busy audit log.

ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS title            varchar(200),
    ADD COLUMN IF NOT EXISTS priority         varchar(10) NOT NULL DEFAULT 'NORMAL',
    ADD COLUMN IF NOT EXISTS created_by       uuid REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS completed_by     uuid REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS completion_notes text,
    ADD COLUMN IF NOT EXISTS assignment_id    uuid;

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_priority_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_priority_check CHECK (priority IN ('LOW', 'NORMAL', 'HIGH'));

CREATE INDEX IF NOT EXISTS idx_tasks_assignment
    ON tasks (assignment_id) WHERE assignment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_completed
    ON tasks (completed_at DESC) WHERE completed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_created_by
    ON tasks (created_by, created_at DESC) WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_actor_created
    ON audit_log (actor_id, created_at DESC);
