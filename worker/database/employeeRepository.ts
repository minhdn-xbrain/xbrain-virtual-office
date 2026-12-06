import type { EmployeeAccount, EmployeeFields, EmployeePage, EmployeeQuery } from '../../src/kernel/types/employee';
import type { OfficeAuditLogEntry } from '../../src/kernel/ports/officeSave';
import { ApiError } from '../middleware/http';
import { employeeUser, type AuthenticatedSession, type EmployeeRow } from '../services/auth';

const fields =
  'id, username, display_name, is_admin, avatar_preset_id, clothing_color_id, created_at, department, job_title, status, revision';
const adminSession = `EXISTS (
  SELECT 1 FROM auth_sessions s JOIN employee_accounts a ON a.id = s.employee_id
  WHERE s.token_hash = ? AND a.id = ? AND a.is_admin = 1 AND a.status = 'active' AND s.expires_at > ?
)`;

function employeeAccount(row: EmployeeRow): EmployeeAccount {
  return {
    ...employeeUser(row),
    department: row.department,
    jobTitle: row.job_title,
    status: row.status,
    revision: row.revision,
  };
}

export async function listEmployees(db: D1Database) {
  const { results } = await db.prepare(`SELECT ${fields} FROM employee_accounts ORDER BY username`).all<EmployeeRow>();
  return results.map(employeeUser);
}

export async function findEmployees(db: D1Database, query: EmployeeQuery): Promise<EmployeePage> {
  const { q, role, status, department, page, pageSize = 15 } = query;
  const where: string[] = [];
  const values: (string | number)[] = [];
  if (q) {
    where.push(
      `instr(lower(username || ' ' || display_name || ' ' || coalesce(department, '') || ' ' || coalesce(job_title, '')), lower(?)) > 0`,
    );
    values.push(q);
  }
  if (role) {
    where.push('is_admin = ?');
    values.push(Number(role === 'admin'));
  }
  if (status) {
    where.push('status = ?');
    values.push(status);
  }
  if (department) {
    where.push('department = ?');
    values.push(department);
  }
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, count, departments] = await db.batch<EmployeeRow | { total: number } | { department: string }>([
    db
      .prepare(`SELECT ${fields} FROM employee_accounts ${filter} ORDER BY username LIMIT ? OFFSET ?`)
      .bind(...values, pageSize, (page - 1) * pageSize),
    db.prepare(`SELECT COUNT(*) AS total FROM employee_accounts ${filter}`).bind(...values),
    db.prepare('SELECT DISTINCT department FROM employee_accounts WHERE department IS NOT NULL ORDER BY department'),
  ]);
  return {
    employees: (rows.results as EmployeeRow[]).map(employeeAccount),
    total: (count.results[0] as { total: number }).total,
    departments: (departments.results as { department: string }[]).map(({ department }) => department),
    page,
    pageSize,
  };
}

async function writeAccount(
  db: D1Database,
  statement: D1PreparedStatement,
  audit: OfficeAuditLogEntry,
  revokeFor?: string,
): Promise<{ employee: EmployeeAccount; revoked: string[] }> {
  const statements = [
    statement,
    db
      .prepare('INSERT INTO audit_logs (id, created_at, payload) SELECT ?, ?, ? WHERE changes() = 1')
      .bind(audit.id, audit.timestamp, JSON.stringify(audit)),
  ];
  if (revokeFor)
    statements.push(
      db
        .prepare(
          `
    DELETE FROM auth_sessions WHERE employee_id = ? AND EXISTS (SELECT 1 FROM audit_logs WHERE id = ?)
    RETURNING token_hash
  `,
        )
        .bind(revokeFor, audit.id),
    );

  try {
    const [written, , sessions] = await db.batch<EmployeeRow | { token_hash: string }>(statements);
    const row = written.results[0] as EmployeeRow | undefined;
    if (!row)
      throw new ApiError(
        409,
        'EMPLOYEE_CONFLICT',
        'The account or administrator session changed. Refresh and try again.',
      );
    return {
      employee: employeeAccount(row),
      revoked: sessions?.results.map((item) => (item as { token_hash: string }).token_hash) ?? [],
    };
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: employee_accounts\.username/i.test(error.message)) {
      throw new ApiError(409, 'USERNAME_TAKEN', 'This username is already in use.');
    }
    throw error;
  }
}

export function addEmployee(
  db: D1Database,
  session: AuthenticatedSession,
  employee: EmployeeFields,
  passwordHash: string,
) {
  const now = Date.now();
  const id = `employee:${crypto.randomUUID()}`;
  const statement = db
    .prepare(
      `INSERT INTO employee_accounts
    (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at, department, job_title, status)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${adminSession}
    RETURNING ${fields}
  `,
    )
    .bind(
      id,
      employee.username,
      employee.displayName,
      passwordHash,
      Number(employee.role === 'admin'),
      employee.avatarPresetId,
      employee.clothingColorId,
      now,
      employee.department,
      employee.jobTitle,
      employee.status,
      session.tokenHash,
      session.user.id,
      now,
    );
  return writeAccount(db, statement, {
    id: crypto.randomUUID(),
    timestamp: now,
    actorId: session.user.id,
    action: 'admin.employee.create',
    detail: employee.username,
  });
}

export async function updateEmployee(
  db: D1Database,
  session: AuthenticatedSession,
  id: string,
  revision: number,
  patch: Partial<EmployeeFields>,
  passwordHash?: string,
) {
  const prior = await db.prepare(`SELECT ${fields} FROM employee_accounts WHERE id = ?`).bind(id).first<EmployeeRow>();
  if (!prior) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'The employee account does not exist.');
  const existing: EmployeeFields = {
    username: prior.username,
    displayName: prior.display_name,
    department: prior.department,
    jobTitle: prior.job_title,
    role: prior.is_admin ? 'admin' : 'employee',
    status: prior.status,
    avatarPresetId: prior.avatar_preset_id,
    clothingColorId: prior.clothing_color_id,
  };
  const next = { ...existing, ...patch };
  if (id === session.user.id && (next.role !== 'admin' || next.status !== 'active')) {
    throw new ApiError(409, 'OWN_ADMIN_ACCESS', 'You cannot remove your own administrator access.');
  }
  const revoke = passwordHash !== undefined || next.role !== existing.role || next.status !== existing.status;
  const now = Date.now();
  const statement = db
    .prepare(
      `UPDATE employee_accounts
    SET username = ?, display_name = ?, department = ?, job_title = ?, is_admin = ?, status = ?,
        avatar_preset_id = ?, clothing_color_id = ?, password_hash = coalesce(?, password_hash), revision = revision + 1
    WHERE id = ? AND revision = ? AND ${adminSession}
    RETURNING ${fields}
  `,
    )
    .bind(
      next.username,
      next.displayName,
      next.department,
      next.jobTitle,
      Number(next.role === 'admin'),
      next.status,
      next.avatarPresetId,
      next.clothingColorId,
      passwordHash ?? null,
      id,
      revision,
      session.tokenHash,
      session.user.id,
      now,
    );
  const detail =
    passwordHash !== undefined
      ? next.username
      : `${existing.username} → ${next.username} · ${existing.role}/${existing.status} → ${next.role}/${next.status}`;
  return writeAccount(
    db,
    statement,
    {
      id: crypto.randomUUID(),
      timestamp: now,
      actorId: session.user.id,
      action: passwordHash !== undefined ? 'admin.employee.password_reset' : 'admin.employee.update',
      detail,
    },
    revoke ? id : undefined,
  );
}
