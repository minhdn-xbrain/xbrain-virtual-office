import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import type { EmployeeManagementService } from '../../../kernel/ports/AuthPort';
import {
  EMPLOYEE_ROLES,
  EMPLOYEE_STATUSES,
  type EmployeeAccount,
  type EmployeeFields,
  type EmployeePage,
  type EmployeeQuery,
} from '../../../kernel/types/employee';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../../../world/config/avatars';
import { AvatarPreviewSvg } from '../../../ui/shared/AvatarPreviewSvg';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

const statusLabel = { active: 'Đang hoạt động', suspended: 'Tạm đình chỉ', deactivated: 'Đã vô hiệu hóa' };
const statusTone = {
  active: 'bg-emerald-50 text-emerald-800',
  suspended: 'bg-amber-100 text-amber-900',
  deactivated: 'bg-slate-200 text-slate-700',
};
const roleLabel = { employee: 'Nhân viên', admin: 'Quản trị viên' };
const inputClass = `min-h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 ${FOCUS_RING}`;
const buttonClass = `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 ${FOCUS_RING}`;
const primaryClass = `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#a94f25] px-3 py-2 text-xs font-bold text-white hover:bg-[#8b411e] disabled:opacity-45 ${FOCUS_RING}`;
const emptyFields: EmployeeFields = {
  username: '',
  displayName: '',
  department: null,
  jobTitle: null,
  role: 'employee',
  status: 'active',
  avatarPresetId: AVATAR_PRESETS[0].id,
  clothingColorId: CLOTHING_COLORS[0].id,
};

type Editor = { kind: 'create' } | { kind: 'edit' | 'password'; employee: EmployeeAccount };

function errorMessage(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  switch (code) {
    case 'USERNAME_TAKEN':
      return 'Tên đăng nhập đã được sử dụng.';
    case 'EMPLOYEE_CONFLICT':
      return 'Tài khoản đã thay đổi. Đóng biểu mẫu, tải lại danh sách và thử lại.';
    case 'OWN_ADMIN_ACCESS':
      return 'Bạn cần giữ quyền quản trị và trạng thái hoạt động cho tài khoản của mình.';
    case 'FORBIDDEN':
    case 'SESSION_REQUIRED':
      return 'Bạn cần đăng nhập với quyền quản trị.';
    case 'INVALID_REQUEST':
      return 'Vui lòng kiểm tra thông tin đã nhập.';
    default:
      return 'Không thể hoàn tất thao tác. Vui lòng thử lại.';
  }
}

function EmployeeEditor({
  editor,
  management,
  currentUserId,
  onCancel,
  onSave,
}: {
  editor: Editor;
  management: EmployeeManagementService;
  currentUserId: string;
  onCancel: () => void;
  onSave: (employee: EmployeeAccount) => void;
}) {
  const employee = editor.kind === 'create' ? undefined : editor.employee;
  const initial: EmployeeFields = employee
    ? {
        username: employee.username,
        displayName: employee.displayName,
        department: employee.department,
        jobTitle: employee.jobTitle,
        role: employee.roles.includes('admin') ? 'admin' : 'employee',
        status: employee.status,
        avatarPresetId: employee.avatarPresetId,
        clothingColorId: employee.clothingColorId,
      }
    : emptyFields;
  const [fields, setFields] = useState(initial);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector('input')?.focus();
  }, []);
  const reset = editor.kind === 'password';
  const protectOwnAccess = employee?.id === currentUserId;
  const changes = Object.fromEntries(
    (Object.keys(fields) as (keyof EmployeeFields)[])
      .filter((key) => fields[key] !== initial[key])
      .map((key) => [key, fields[key]]),
  ) as Partial<EmployeeFields>;
  const setField = <K extends keyof EmployeeFields>(key: K, value: EmployeeFields[K]) =>
    setFields((prev) => ({ ...prev, [key]: value }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || (editor.kind === 'edit' && !Object.keys(changes).length)) return;
    setPending(true);
    setError('');
    try {
      const result = !employee
        ? await management.create({ ...fields, password })
        : reset
          ? await management.resetPassword(employee.id, employee.revision, password)
          : await management.update(employee.id, { ...changes, revision: employee.revision });
      onSave(result);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      ref={form}
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-[#D8BB8E] bg-white p-4"
      data-testid="employee-editor"
    >
      <h4 className="text-sm font-bold text-slate-900">
        {reset
          ? `Đặt lại mật khẩu cho @${employee?.username}`
          : employee
            ? `Chỉnh sửa @${employee.username}`
            : 'Thêm nhân viên'}
      </h4>
      <fieldset disabled={pending} className="space-y-4">
        {!reset && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Tên đăng nhập
                <input
                  className={inputClass}
                  name="username"
                  value={fields.username}
                  onChange={(event) => setField('username', event.target.value)}
                  required
                  maxLength={64}
                  pattern="[A-Za-z0-9._\u002D]+"
                  autoComplete="off"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Tên hiển thị
                <input
                  className={inputClass}
                  name="displayName"
                  value={fields.displayName}
                  onChange={(event) => setField('displayName', event.target.value)}
                  required
                  maxLength={24}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Phòng ban
                <input
                  className={inputClass}
                  name="department"
                  value={fields.department ?? ''}
                  onChange={(event) => setField('department', event.target.value)}
                  maxLength={80}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Chức danh
                <input
                  className={inputClass}
                  name="jobTitle"
                  value={fields.jobTitle ?? ''}
                  onChange={(event) => setField('jobTitle', event.target.value)}
                  maxLength={80}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Vai trò
                <select
                  className={inputClass}
                  value={fields.role}
                  disabled={protectOwnAccess}
                  onChange={(event) => setField('role', event.target.value as EmployeeFields['role'])}
                >
                  {EMPLOYEE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel[role]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Trạng thái tài khoản
                <select
                  className={inputClass}
                  value={fields.status}
                  disabled={protectOwnAccess}
                  onChange={(event) => setField('status', event.target.value as EmployeeFields['status'])}
                >
                  {EMPLOYEE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {statusLabel[status]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-3">
              <AvatarPreviewSvg presetId={fields.avatarPresetId} clothingColorId={fields.clothingColorId} size={44} />
              <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Nhân vật mặc định
                  <select
                    className={inputClass}
                    value={fields.avatarPresetId}
                    onChange={(event) => setField('avatarPresetId', event.target.value)}
                  >
                    {!AVATAR_PRESETS.some((entry) => entry.id === fields.avatarPresetId) && (
                      <option value={fields.avatarPresetId}>{fields.avatarPresetId}</option>
                    )}
                    {AVATAR_PRESETS.map((avatar) => (
                      <option key={avatar.id} value={avatar.id}>
                        {avatar.nameVi}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Màu trang phục
                  <select
                    className={inputClass}
                    value={fields.clothingColorId}
                    onChange={(event) => setField('clothingColorId', event.target.value)}
                  >
                    {!CLOTHING_COLORS.some((entry) => entry.id === fields.clothingColorId) && (
                      <option value={fields.clothingColorId}>{fields.clothingColorId}</option>
                    )}
                    {CLOTHING_COLORS.map((color) => (
                      <option key={color.id} value={color.id}>
                        {color.nameVi}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </>
        )}
        {(!employee || reset) && (
          <label className="block text-xs font-semibold text-slate-700">
            {reset ? 'Mật khẩu mới' : 'Mật khẩu ban đầu'}
            <input
              className={inputClass}
              type="password"
              name="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={14}
              maxLength={256}
              required
            />
            <span className="mt-1 block font-normal text-slate-600">
              Tối thiểu 14 ký tự.{' '}
              {reset
                ? 'Thao tác này kết thúc các phiên đăng nhập hiện tại.'
                : 'Gửi mật khẩu qua một kênh riêng an toàn.'}
            </span>
          </label>
        )}
      </fieldset>
      {error && (
        <p className="text-xs font-medium text-red-800" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} onClick={onCancel} disabled={pending}>
          Hủy
        </button>
        <button
          type="submit"
          className={primaryClass}
          disabled={pending || (editor.kind === 'edit' && !Object.keys(changes).length)}
        >
          {pending ? 'Đang lưu…' : employee ? 'Lưu thay đổi' : 'Tạo tài khoản'}
        </button>
      </div>
    </form>
  );
}

export function EmployeeManagementPanel({
  management,
  currentUserId,
}: {
  management: EmployeeManagementService;
  currentUserId: string;
}) {
  const [query, setQuery] = useState<EmployeeQuery>({ page: 1 });
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<EmployeePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const editorOpener = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (!editor && editorOpener.current?.isConnected) editorOpener.current.focus({ preventScroll: true });
  }, [editor]);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void management
      .list(query)
      .then((response) => {
        if (!active) return;
        const lastPage = Math.max(1, Math.ceil(response.total / response.pageSize));
        if (query.page > lastPage) setQuery({ ...query, page: lastPage });
        else setResult(response);
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [management, query, reload]);

  const filter = (patch: Partial<EmployeeQuery>) => setQuery((prior) => ({ ...prior, ...patch, page: 1 }));
  const startEditing = (mode: Editor, opener: HTMLButtonElement) => {
    editorOpener.current = opener;
    setNotice('');
    setEditor(mode);
  };
  const finishEditing = (employee: EmployeeAccount) => {
    setEditor(null);
    setNotice(
      editor?.kind === 'create'
        ? `Đã tạo tài khoản @${employee.username}.`
        : editor?.kind === 'password'
          ? `Đã đặt lại mật khẩu cho @${employee.username}.`
          : `Đã cập nhật @${employee.username}.`,
    );
    setReload((prior) => prior + 1);
  };
  const pageCount = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const departments = new Set(result?.departments ?? []);
  if (query.department) departments.add(query.department);

  return (
    <section className="space-y-3" data-testid="admin-people-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-slate-900">Quản lý nhân viên</h3>
        <button
          type="button"
          className={primaryClass}
          onClick={(event) => startEditing({ kind: 'create' }, event.currentTarget)}
          disabled={Boolean(editor)}
        >
          <Plus size={15} aria-hidden="true" /> Thêm nhân viên
        </button>
      </div>
      {notice && (
        <p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
          {notice}
        </p>
      )}
      {editor && (
        <EmployeeEditor
          editor={editor}
          currentUserId={currentUserId}
          management={management}
          onCancel={() => setEditor(null)}
          onSave={finishEditing}
        />
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          filter({ q: search.trim() });
        }}
        className="flex gap-2"
      >
        <input
          className={inputClass}
          type="search"
          aria-label="Tìm nhân viên"
          placeholder="Tên, tài khoản, phòng ban hoặc chức danh"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            if (!event.target.value) filter({ q: undefined });
          }}
          maxLength={100}
        />
        <button type="submit" className={buttonClass}>
          <Search size={15} aria-hidden="true" /> Tìm
        </button>
      </form>
      <div className="grid gap-2 sm:grid-cols-3">
        <select
          className={inputClass}
          aria-label="Lọc theo vai trò"
          value={query.role ?? ''}
          onChange={(event) => filter({ role: (event.target.value || undefined) as EmployeeQuery['role'] })}
        >
          <option value="">Mọi vai trò</option>
          {EMPLOYEE_ROLES.map((role) => (
            <option key={role} value={role}>
              {roleLabel[role]}
            </option>
          ))}
        </select>
        <select
          className={inputClass}
          aria-label="Lọc theo trạng thái"
          value={query.status ?? ''}
          onChange={(event) => filter({ status: (event.target.value || undefined) as EmployeeQuery['status'] })}
        >
          <option value="">Mọi trạng thái</option>
          {EMPLOYEE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {statusLabel[status]}
            </option>
          ))}
        </select>
        <select
          className={inputClass}
          aria-label="Lọc theo phòng ban"
          value={query.department ?? ''}
          onChange={(event) => filter({ department: event.target.value || undefined })}
        >
          <option value="">Mọi phòng ban</option>
          {[...departments].map((department) => (
            <option key={department} value={department}>
              {department}
            </option>
          ))}
        </select>
      </div>
      {loading ? (
        <p className="p-3 text-xs text-slate-600" role="status">
          Đang tải danh sách…
        </p>
      ) : error ? (
        <div className="flex items-center gap-3">
          <p role="alert" className="text-xs text-red-800">
            {error}
          </p>
          <button type="button" className={buttonClass} onClick={() => setReload((prior) => prior + 1)}>
            Tải lại
          </button>
        </div>
      ) : result?.employees.length ? (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {result.employees.map((employee) => (
            <li key={employee.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <AvatarPreviewSvg
                presetId={employee.avatarPresetId}
                clothingColorId={employee.clothingColorId}
                size={34}
              />
              <div className="min-w-32 flex-1">
                <p className="break-words text-sm font-semibold text-slate-900">{employee.displayName}</p>
                <p className="break-words text-xs text-slate-600">
                  {['@' + employee.username, employee.department, employee.jobTitle].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex min-w-24 flex-col items-start gap-1">
                <span className="text-xs text-slate-700">
                  {employee.roles.includes('admin') ? roleLabel.admin : roleLabel.employee}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${statusTone[employee.status]}`}>
                  {statusLabel[employee.status]}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={buttonClass}
                  disabled={Boolean(editor)}
                  onClick={(event) => startEditing({ kind: 'edit', employee }, event.currentTarget)}
                >
                  Chỉnh sửa
                </button>
                <button
                  type="button"
                  className={buttonClass}
                  disabled={Boolean(editor)}
                  onClick={(event) => startEditing({ kind: 'password', employee }, event.currentTarget)}
                >
                  Đặt lại mật khẩu
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
          Không tìm thấy nhân viên phù hợp.
        </p>
      )}
      {result && !error && (
        <nav
          aria-label="Trang danh sách nhân viên"
          className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
        >
          <span>
            {result.total} tài khoản · Trang {query.page}/{pageCount}
          </span>
          <div className="flex gap-2">
            <button
              className={buttonClass}
              type="button"
              aria-label="Trang trước"
              disabled={loading || query.page <= 1}
              onClick={() => setQuery({ ...query, page: query.page - 1 })}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              className={buttonClass}
              type="button"
              aria-label="Trang sau"
              disabled={loading || query.page >= pageCount}
              onClick={() => setQuery({ ...query, page: query.page + 1 })}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
