import { useOfficeOverlayStore } from '../../../ui/overlay/useOfficeOverlayStore';
import { overlayManager } from '../../../ui/overlay/OverlayManager';
import type { SeasonalEventId } from '../../../kernel/types/activity';
import { useIdentityStore } from '../store/useIdentityStore';
import { useOfficeAdminStore } from '../store/useOfficeAdminStore';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CalendarDays, ClipboardList, Settings2, Users, X } from 'lucide-react';
import {
  getEffectivePermissions,
  getPermissionDeniedReason,
  getRoleDisplayLabel,
  hasPermission,
} from '../domain/permissionPolicy';
import type { EmployeeManagementService } from '../../../kernel/ports/AuthPort';
import { EmployeeManagementPanel } from './EmployeeManagementPanel';
import type { SessionUser } from '../../../kernel/types/identity';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

type AdminTab = 'config' | 'people' | 'assets' | 'events';
const dialogSelector = 'dialog, [role="dialog"], [role="alertdialog"]';
const tabStopSelector = 'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]';

export default function AdminConsoleModal({
  activeSeasonalEvent,
  events,
  listEmployees,
  employeeManagement,
  npcEnabled,
  updateNpcEnabled,
  assetAdministration,
}: {
  activeSeasonalEvent: SeasonalEventId;
  events: ReadonlyArray<{ id: SeasonalEventId; nameVi: string; descriptionVi: string; accentColor: string }>;
  listEmployees: () => Promise<SessionUser[]>;
  employeeManagement?: EmployeeManagementService;
  assetAdministration?: ReactNode;
  npcEnabled: boolean | null;
  updateNpcEnabled?: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
}) {
  const sessionUser = useIdentityStore((state) => state.sessionUser);
  const closeActiveModal = useOfficeOverlayStore((state) => state.closeActiveModal);
  const dialogRef = useRef<HTMLDivElement>(null);
  const guestAccessEnabled = useOfficeAdminStore((s) => s.guestAccessEnabled);
  const announcementMessage = useOfficeAdminStore((s) => s.announcementMessage);
  const auditLogs = useOfficeAdminStore((s) => s.auditLogs);
  const updateOfficeConfiguration = useOfficeAdminStore((state) => state.updateOfficeConfiguration);
  const broadcastAnnouncement = useOfficeAdminStore((state) => state.broadcastAnnouncement);
  const setSeasonalEvent = useOfficeAdminStore((state) => state.setSeasonalEvent);
  const [npcSaving, setNpcSaving] = useState(false);
  const [npcError, setNpcError] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('config');
  const [employees, setEmployees] = useState<SessionUser[]>([]);
  const [announcementDraft, setAnnouncementDraft] = useState(announcementMessage);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [directoryError, setDirectoryError] = useState(false);
  const canAccessConsole = hasPermission(sessionUser, 'admin.console.access');
  const canConfigureOffice = hasPermission(sessionUser, 'admin.office.configure');
  const canBroadcast = hasPermission(sessionUser, 'admin.announcement.broadcast');
  const canTriggerEvents = hasPermission(sessionUser, 'admin.event.trigger');
  const canViewRoles = hasPermission(sessionUser, 'admin.roles.view');
  const management = hasPermission(sessionUser, 'admin.employees.manage') ? employeeManagement : undefined;

  useEffect(() => {
    setAnnouncementDraft(announcementMessage);
  }, [announcementMessage]);

  useEffect(() => {
    if (!canAccessConsole) return;
    const containTab = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (event.key !== 'Tab' || event.defaultPrevented || !dialog || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const topmost = overlayManager.getTopmostOverlay();
      if (topmost && topmost.id !== 'modal:adminConsole') return;

      const active = document.activeElement;
      const activeDialog = active?.closest(dialogSelector);
      if (activeDialog && activeDialog !== dialog && dialog.contains(activeDialog)) return;

      // Recalculate from the live panel: switching tabs or changing permissions can move either edge.
      const stops = Array.from(dialog.querySelectorAll<HTMLElement>(tabStopSelector)).filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(':disabled') &&
          !element.closest('[inert]') &&
          element.closest(dialogSelector) === dialog &&
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility === 'visible',
      );
      const first = stops[0];
      const last = stops[stops.length - 1];
      const focusLost = active === dialog || !dialog.contains(active);
      const atEdge = event.shiftKey ? active === first : active === last;
      if (focusLost || atEdge || !first) {
        event.preventDefault();
        ((event.shiftKey ? last : first) ?? dialog).focus();
      }
    };
    // A disappearing/disabled focused control may leave focus on body, outside the dialog's event path.
    document.addEventListener('keydown', containTab);
    return () => document.removeEventListener('keydown', containTab);
  }, [canAccessConsole]);

  useEffect(() => {
    if (activeTab !== 'people' || !canViewRoles || management) {
      setLoadingDirectory(false);
      return;
    }
    let active = true;
    setLoadingDirectory(true);
    setDirectoryError(false);
    void listEmployees()
      .then((entries) => {
        if (active) setEmployees(entries);
      })
      .catch(() => {
        if (active) setDirectoryError(true);
      })
      .finally(() => {
        if (active) setLoadingDirectory(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, canViewRoles, listEmployees, management]);

  if (!canAccessConsole) return null;

  const toggleNpcs = async () => {
    if (!canConfigureOffice || npcEnabled === null || npcSaving || !updateNpcEnabled) return;
    setNpcSaving(true);
    setNpcError('');
    try {
      const result = await updateNpcEnabled(!npcEnabled);
      if (!result.ok)
        setNpcError(
          result.error === 'FORBIDDEN'
            ? 'Bạn cần quyền quản trị để thay đổi cấu hình NPC.'
            : 'Không thể lưu cấu hình NPC. Vui lòng thử lại.',
        );
    } catch {
      setNpcError('Không thể lưu cấu hình NPC. Vui lòng thử lại.');
    } finally {
      setNpcSaving(false);
    }
  };

  const handleAnnouncementSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await broadcastAnnouncement(announcementDraft);
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Settings2 }> = [
    { id: 'config', label: 'Cấu hình chung', icon: Settings2 },
    ...(canViewRoles ? [{ id: 'people' as const, label: 'Nhân sự & Quyền', icon: Users }] : []),
    ...(assetAdministration && hasPermission(sessionUser, 'admin.employees.manage')
      ? [{ id: 'assets' as const, label: 'Tài sản', icon: ClipboardList }]
      : []),
    { id: 'events', label: 'Sự kiện & Nhật ký', icon: ClipboardList },
  ];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-console-title"
      tabIndex={-1}
      data-testid="admin-console-modal"
      data-overlay-id="modal:adminConsole"
      className="pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-3 sm:p-5"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeActiveModal();
      }}
    >
      <section className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#fff0e7] text-[#DF7138]">
                <Settings2 className="h-4 w-4" />
              </span>
              <h2 id="admin-console-title" className="text-base font-bold text-slate-900">
                Bảng điều khiển Quản trị
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Phiên quản trị: {sessionUser?.displayName ?? 'Admin'} · {getRoleDisplayLabel(sessionUser)}
            </p>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="Đóng Bảng điều khiển Quản trị"
            onClick={closeActiveModal}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <nav
          className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5"
          aria-label="Các mục quản trị"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${FOCUS_RING} ${activeTab === tab.id ? 'bg-[#626568] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {activeTab === 'config' && (
            <div className="space-y-5" data-testid="admin-config-tab">
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Quản lý NPC</h3>
                    <p className="mt-1 text-xs text-slate-600" role="status" data-testid="admin-npc-status">
                      {npcEnabled === null
                        ? 'Đang kết nối với văn phòng…'
                        : npcEnabled
                          ? 'Đang bật · NPC hoạt động tự động.'
                          : 'Đang tắt · NPC đã dừng hoạt động và được ẩn.'}
                    </p>
                    {!updateNpcEnabled && (
                      <p className="mt-1 text-xs text-slate-600">Cấu hình chung có trong chế độ trực tuyến.</p>
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Bật NPC"
                    aria-checked={npcEnabled === true}
                    disabled={!canConfigureOffice || !updateNpcEnabled || npcEnabled === null || npcSaving}
                    data-testid="admin-npc-toggle"
                    onClick={() => {
                      void toggleNpcs();
                    }}
                    className={`min-h-9 rounded-lg bg-[#DF7138] px-4 py-2 text-xs font-bold text-white hover:bg-[#c65f2d] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    {npcSaving ? 'Đang lưu…' : npcEnabled ? 'Tắt NPC' : 'Bật NPC'}
                  </button>
                </div>
                {npcError && (
                  <p className="mt-2 text-xs font-medium text-red-700" role="alert">
                    {npcError}
                  </p>
                )}
              </section>
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Quyền truy cập Khách</h3>
                    <p className="mt-1 text-xs text-slate-600">
                      Cho phép hoặc tạm dừng tạo phiên Guest mới trên trình duyệt này.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      data-testid="admin-guest-access-toggle"
                      checked={guestAccessEnabled}
                      disabled={!canConfigureOffice}
                      title={
                        canConfigureOffice
                          ? 'Bật hoặc tắt Guest access'
                          : getPermissionDeniedReason('admin.office.configure')
                      }
                      onChange={(event) => {
                        void updateOfficeConfiguration(event.target.checked);
                      }}
                      className="h-4 w-4 accent-[#DF7138]"
                    />
                    {guestAccessEnabled ? 'Đang bật' : 'Đang tắt'}
                  </label>
                </div>
              </section>

              <form onSubmit={handleAnnouncementSubmit} className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-bold text-slate-900">Thông báo văn phòng</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Nội dung được lưu vào Shared Local World và hiển thị trên Bảng thông báo A01.
                </p>
                <textarea
                  value={announcementDraft}
                  onChange={(event) => setAnnouncementDraft(event.target.value)}
                  maxLength={500}
                  rows={4}
                  aria-label="Nội dung thông báo văn phòng"
                  className="mt-3 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#DF7138] focus:ring-2 focus:ring-[#DF7138]/20"
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500">{announcementDraft.length}/500 ký tự</span>
                  <button
                    type="submit"
                    disabled={!canBroadcast}
                    title={
                      canBroadcast ? 'Lưu và phát thông báo' : getPermissionDeniedReason('admin.announcement.broadcast')
                    }
                    className={`min-h-9 rounded-lg bg-[#DF7138] px-4 py-2 text-xs font-bold text-white hover:bg-[#c65f2d] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    Lưu & cập nhật bảng tin
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'people' &&
            canViewRoles &&
            (management && sessionUser ? (
              <EmployeeManagementPanel currentUserId={sessionUser.id} management={management} />
            ) : (
              <section className="space-y-3" data-testid="admin-people-tab">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Danh bạ tài khoản Nhân viên</h3>
                    <p className="mt-1 text-xs text-slate-600">Danh bạ mẫu của chế độ cục bộ.</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                    {employees.length} tài khoản
                  </span>
                </div>
                {loadingDirectory ? (
                  <p className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
                    Đang tải danh bạ...
                  </p>
                ) : directoryError ? (
                  <p className="text-xs text-red-800" role="alert">
                    Không thể tải danh bạ.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {employees.map((employee) => (
                      <article key={employee.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">{employee.displayName}</h4>
                            <p className="mt-0.5 text-xs text-slate-500">
                              @{employee.username} · {employee.accountType}
                            </p>
                          </div>
                          <span className="rounded-md bg-[#f8e7dc] px-2 py-1 text-[10px] font-bold text-[#8a482a]">
                            {getRoleDisplayLabel(employee)}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {employee.roles.map((role) => (
                            <span
                              key={role}
                              className="rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700"
                            >
                              {role}
                            </span>
                          ))}
                        </div>
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                          {getEffectivePermissions(employee).size} quyền hiệu lực:{' '}
                          {Array.from(getEffectivePermissions(employee)).join(' · ')}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            ))}

          {activeTab === 'assets' && hasPermission(sessionUser, 'admin.employees.manage') && assetAdministration}
          {activeTab === 'events' && (
            <div className="space-y-5" data-testid="admin-events-tab">
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-[#DF7138]" />
                  <h3 className="text-sm font-bold text-slate-900">Điều khiển sự kiện theo mùa</h3>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Chỉ Admin có thể kích hoạt hoặc kết thúc sự kiện văn phòng.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {events.map((event) => (
                    <button
                      key={event.id}
                      type="button"
                      aria-pressed={activeSeasonalEvent === event.id}
                      disabled={!canTriggerEvents}
                      title={canTriggerEvents ? 'Cập nhật sự kiện' : getPermissionDeniedReason('admin.event.trigger')}
                      onClick={() => {
                        void setSeasonalEvent(event.id);
                      }}
                      className={`min-h-9 rounded-lg border px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING} ${activeSeasonalEvent === event.id ? 'border-[#DF7138] bg-[#fff0e7] text-[#a94f25]' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                      {event.id === 'normal' ? 'Kết thúc sự kiện' : `Kích hoạt ${event.nameVi}`}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-slate-600">
                  Đang hoạt động:{' '}
                  <strong>{events.find((event) => event.id === activeSeasonalEvent)?.nameVi ?? 'Bình thường'}</strong>
                </p>
              </section>

              <form onSubmit={handleAnnouncementSubmit} className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-bold text-slate-900">Phát thông báo toàn văn phòng</h3>
                <textarea
                  value={announcementDraft}
                  onChange={(event) => setAnnouncementDraft(event.target.value)}
                  maxLength={500}
                  rows={3}
                  aria-label="Nội dung phát thông báo"
                  className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#DF7138] focus:ring-2 focus:ring-[#DF7138]/20"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={!canBroadcast}
                    title={canBroadcast ? 'Phát thông báo' : getPermissionDeniedReason('admin.announcement.broadcast')}
                    className={`min-h-9 rounded-lg bg-[#DF7138] px-4 py-2 text-xs font-bold text-white hover:bg-[#c65f2d] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    Phát thông báo
                  </button>
                </div>
              </form>

              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-900">Nhật ký quản trị & hoạt động bàn</h3>
                  <span className="text-[11px] text-slate-500">{auditLogs.length} mục gần nhất</span>
                </div>
                {auditLogs.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">Chưa có hoạt động được ghi nhận.</p>
                ) : (
                  <ol className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                    {[...auditLogs].reverse().map((entry) => (
                      <li key={entry.id} className="rounded-lg bg-slate-50 px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span className="font-semibold text-slate-700">{entry.action}</span>
                          <time dateTime={new Date(entry.timestamp).toISOString()}>
                            {new Date(entry.timestamp).toLocaleString('vi-VN')}
                          </time>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-700">{entry.detail}</p>
                        <p className="mt-1 text-[10px] text-slate-500">Actor: {entry.actorId}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
