CREATE TABLE gift_campaign_schedules (
  campaign_id TEXT PRIMARY KEY NOT NULL CHECK (length(campaign_id) BETWEEN 3 AND 40),
  owner_id TEXT NOT NULL REFERENCES employee_accounts(id) ON DELETE RESTRICT,
  due_at INTEGER NOT NULL CHECK (typeof(due_at) = 'integer'),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND due_at > created_at),
  recipient_count INTEGER NOT NULL CHECK (typeof(recipient_count) = 'integer' AND recipient_count BETWEEN 1 AND 10),
  request_json TEXT NOT NULL CHECK (json_valid(request_json)),
  status TEXT NOT NULL CHECK (status IN ('scheduled','sent','cancelled','failed')),
  completed_at INTEGER,
  error_vi TEXT,
  CHECK ((status = 'scheduled') = (completed_at IS NULL)),
  CHECK ((status = 'failed') = (error_vi IS NOT NULL))
);
CREATE INDEX gift_campaign_schedules_due ON gift_campaign_schedules(status, due_at);
CREATE INDEX gift_campaign_schedules_owner ON gift_campaign_schedules(owner_id, status, due_at);
CREATE TRIGGER gift_campaign_schedule_terminal BEFORE UPDATE OF status ON gift_campaign_schedules
  WHEN OLD.status <> 'scheduled' OR NEW.status = 'scheduled'
BEGIN SELECT RAISE(ABORT, 'CAMPAIGN_ALREADY_CLOSED'); END;
CREATE TRIGGER gift_campaign_schedule_sender BEFORE UPDATE OF status ON gift_campaign_schedules
  WHEN NEW.status = 'sent' AND NOT EXISTS(
    SELECT 1 FROM employee_accounts WHERE id = NEW.owner_id AND status = 'active' AND is_admin = 1
  )
BEGIN SELECT RAISE(ABORT, 'CAMPAIGN_OWNER_NOT_ACTIVE_ADMIN'); END;
