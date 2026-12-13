import { useLayoutEffect, useRef } from 'react';
import { useOfficeOverlayStore } from '../../../ui/overlay/useOfficeOverlayStore';
import { saveConfirmedSessionAppearance, useIdentityStore } from '../store/useIdentityStore';
import type { AvatarCustomization } from '../../../kernel/types/identity';
import { authAdapter } from '../../../app/authAdapter';
import { Glasses, Headphones, UserRoundCog, X } from 'lucide-react';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../../../world/config/avatars';
import { getWorkingStatusDefinition, WORKING_STATUSES } from '../../../world/config/officeContent';
import { getRoleDisplayLabel } from '../domain/permissionPolicy';
import { useWorldStore } from '../../../world/store/useWorldStore';
import { AvatarPreviewSvg } from '../../../ui/shared/AvatarPreviewSvg';
import { FOCUS_RING, getHudTheme } from '../../../ui/hud/hudTheme';

/**
 * Upper-right Player Profile, Working Status & Quick Avatar Customization Popover.
 * Dismissal (Escape + outside-click) is handled centrally by OverlayManager.
 */
export function ProfilePopover({
  activeBadge,
  logout,
}: {
  activeBadge: { badgeColor: string; badgeLabelVi: string } | null;
  logout: () => Promise<void>;
}) {
  const nickname = useIdentityStore((s) => s.nickname);
  const sessionUser = useIdentityStore((s) => s.sessionUser);
  const avatarPresetId = useIdentityStore((s) => s.avatarPresetId);
  const clothingColorId = useIdentityStore((s) => s.clothingColorId);
  const hasGlasses = useIdentityStore((s) => s.hasGlasses);
  const hasHeadphones = useIdentityStore((s) => s.hasHeadphones);
  const workingStatus = useIdentityStore((s) => s.workingStatus);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const profilePopoverOpen = useOfficeOverlayStore((s) => s.profilePopoverOpen);

  const setProfilePopoverOpen = useOfficeOverlayStore((s) => s.setProfilePopoverOpen);
  const setWorkingStatus = useIdentityStore((s) => s.setWorkingStatus);
  const appearanceSaveStatus = useIdentityStore((s) => s.appearanceSaveStatus);
  const savingAppearance = appearanceSaveStatus === 'saving';
  const saveAppearance = (change: Partial<AvatarCustomization>) => {
    if (useIdentityStore.getState().appearanceSaveStatus === 'saving') return;
    void saveConfirmedSessionAppearance(change, (input) => authAdapter.saveSessionAppearance(input));
  };

  const theme = getHudTheme(lightingMode);
  const popoverRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const popover = popoverRef.current;
    const toolbar = popover?.parentElement;
    const topRow = toolbar?.parentElement;
    if (!popover || !toolbar || !topRow) return;

    // The toolbar can wrap and move the popover down on narrow screens.
    const fitToViewport = () => {
      const top = popover.getBoundingClientRect().top;
      const availableHeight = Math.max(0, window.innerHeight - top - 10);
      popover.style.maxHeight = `min(80vh, ${availableHeight}px)`;
    };
    fitToViewport();

    const observer = new ResizeObserver(fitToViewport);
    observer.observe(toolbar);
    observer.observe(topRow);
    window.addEventListener('resize', fitToViewport);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitToViewport);
    };
  }, [profilePopoverOpen]);

  if (!profilePopoverOpen) return null;

  const currentStatus = getWorkingStatusDefinition(workingStatus);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Hồ sơ và tùy chỉnh nhân vật"
      data-testid="profile-popover"
      data-overlay-id="popover:profile"
      className={`pointer-events-auto absolute right-0 top-full z-30 mt-2 max-h-[calc(100dvh-11rem)] w-[min(312px,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl border p-4 ${theme.panelStrong}`}
    >
      {/* Header */}
      <div className={`flex items-center justify-between gap-2 border-b pb-3 ${theme.borderDivider}`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <AvatarPreviewSvg
            presetId={avatarPresetId}
            clothingColorId={clothingColorId}
            hasGlasses={hasGlasses}
            hasHeadphones={hasHeadphones}
            size={42}
            className="shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`truncate text-sm font-bold ${theme.textPrimary}`}>{nickname}</span>
              <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold text-[#8a482a] bg-[#f8e7dc]">
                {getRoleDisplayLabel(sessionUser)}
              </span>
              {activeBadge && (
                <span
                  data-testid="profile-active-badge"
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: activeBadge.badgeColor }}
                >
                  {activeBadge.badgeLabelVi}
                </span>
              )}
            </div>
            <div className={`mt-0.5 flex items-center gap-1.5 text-xs font-medium ${theme.textMuted}`}>
              <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: currentStatus.color }} />
              <span>{currentStatus.labelVi}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setProfilePopoverOpen(false)}
          aria-label="Đóng hồ sơ"
          className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${FOCUS_RING} ${theme.subSurface}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Working Status Selector */}
      <div className="mt-3">
        <div className={`text-[11px] font-semibold ${theme.textMuted}`}>Trạng thái làm việc</div>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          {WORKING_STATUSES.map((st) => {
            const active = st.id === workingStatus;
            return (
              <button
                key={st.id}
                type="button"
                data-testid={`status-btn-${st.id}`}
                aria-pressed={active}
                onClick={(e) => {
                  setWorkingStatus(st.id);
                  e.currentTarget.blur();
                }}
                className={`flex min-h-[34px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  active
                    ? theme.isDark
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-slate-800 bg-slate-900 text-white'
                    : theme.subSurface
                }`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: st.color }} />
                <span className="truncate">{st.labelVi}</span>
              </button>
            );
          })}
        </div>
      </div>

      {savingAppearance && <p role="status">Đang lưu ngoại hình...</p>}
      {appearanceSaveStatus === 'unconfirmed' && (
        <p role="alert">Không xác nhận được ngoại hình đã lưu. Vui lòng thử lại hoặc tải lại.</p>
      )}

      {/* Quick Avatar Preset */}
      <div className="mt-3.5">
        <div className={`text-[11px] font-semibold ${theme.textMuted}`}>Kiểu nhân vật</div>
        <div className="mt-1.5 grid grid-cols-5 gap-1.5">
          {AVATAR_PRESETS.map((preset) => {
            const active = preset.id === avatarPresetId;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`avatar-preset-btn-${preset.id}`}
                aria-pressed={active}
                title={preset.nameVi}
                aria-disabled={savingAppearance}
                onClick={() =>
                  void saveAppearance({
                    avatarPresetId: preset.id,
                    clothingColorId: preset.defaultShirtId,
                    hasGlasses: preset.hasGlasses,
                  })
                }
                className={`flex flex-col items-center rounded-lg border p-1 transition-colors ${FOCUS_RING} ${
                  active
                    ? theme.isDark
                      ? 'border-sky-400 bg-sky-950/80 ring-1 ring-sky-400'
                      : 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                    : theme.subSurface
                }`}
              >
                <AvatarPreviewSvg presetId={preset.id} clothingColorId={preset.defaultShirtId} size={34} />
                <span className={`mt-0.5 max-w-full truncate text-[10px] font-medium ${theme.textSecondary}`}>
                  {preset.id === 'minh'
                    ? 'Minh'
                    : preset.id === 'linh'
                      ? 'Linh'
                      : preset.id === 'huy'
                        ? 'Huy'
                        : preset.id === 'thao'
                          ? 'Thảo'
                          : 'Nam'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Clothing Color Swatches */}
      <div className="mt-3.5">
        <div className={`text-[11px] font-semibold ${theme.textMuted}`}>Màu trang phục</div>
        <div className="mt-1.5 flex items-center gap-2">
          {CLOTHING_COLORS.map((color) => {
            const active = color.id === clothingColorId;
            return (
              <button
                key={color.id}
                type="button"
                data-testid={`clothing-color-btn-${color.id}`}
                aria-pressed={active}
                title={color.nameVi}
                aria-label={`Chọn màu áo ${color.nameVi}`}
                aria-disabled={savingAppearance}
                onClick={() => void saveAppearance({ clothingColorId: color.id })}
                className={`h-8 w-8 rounded-lg border-2 transition-transform ${FOCUS_RING} ${
                  active
                    ? theme.isDark
                      ? 'scale-105 border-white ring-2 ring-sky-400'
                      : 'scale-105 border-slate-900 ring-2 ring-slate-400'
                    : 'border-white/80 shadow-sm'
                }`}
                style={{ backgroundColor: color.primary }}
              />
            );
          })}
        </div>
      </div>

      {/* Accessory Toggles */}
      <div className="mt-3.5">
        <div className={`text-[11px] font-semibold ${theme.textMuted}`}>Phụ kiện nhân vật</div>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="toggle-glasses"
            aria-pressed={hasGlasses}
            aria-disabled={savingAppearance}
            onClick={() => void saveAppearance({ hasGlasses: !hasGlasses })}
            className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
              hasGlasses
                ? theme.isDark
                  ? 'border-sky-400 bg-sky-900/80 text-sky-100'
                  : 'border-blue-600 bg-blue-50 text-blue-800'
                : theme.subSurface
            }`}
          >
            <Glasses className="h-3.5 w-3.5" />
            <span>Kính mắt</span>
          </button>
          <button
            type="button"
            data-testid="toggle-headphones"
            aria-pressed={hasHeadphones}
            aria-disabled={savingAppearance}
            onClick={() => void saveAppearance({ hasHeadphones: !hasHeadphones })}
            className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
              hasHeadphones
                ? theme.isDark
                  ? 'border-sky-400 bg-sky-900/80 text-sky-100'
                  : 'border-blue-600 bg-blue-50 text-blue-800'
                : theme.subSurface
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            <span>Tai nghe</span>
          </button>
        </div>
      </div>

      {/* Return to Welcome */}
      <div className={`mt-3.5 border-t pt-2.5 ${theme.borderDivider}`}>
        <button
          type="button"
          onClick={() => {
            void logout();
          }}
          className={`flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${theme.subSurface}`}
        >
          <UserRoundCog className="h-3.5 w-3.5" />
          <span>Đăng xuất / Đổi tài khoản</span>
        </button>
      </div>
    </div>
  );
}
