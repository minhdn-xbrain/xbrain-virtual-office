ALTER TABLE employee_accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'suspended', 'deactivated'));
ALTER TABLE employee_accounts ADD COLUMN department TEXT;
ALTER TABLE employee_accounts ADD COLUMN job_title TEXT;
ALTER TABLE employee_accounts ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

CREATE INDEX employee_accounts_by_status ON employee_accounts(status, username);
CREATE INDEX employee_accounts_by_department ON employee_accounts(department, username);
CREATE INDEX auth_sessions_by_employee ON auth_sessions(employee_id);
