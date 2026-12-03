import { useEffect, useRef } from 'react';
import { Glasses, Headphones, UserRoundCog, X } from 'lucide-react';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../../config/avatars';
import { getWorkingStatusDefinition, WORKING_STATUSES } from '../../config/officeContent';
import { getAchievementDefinition } from '../../engine/livingOfficeEngine';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useGameStore } from '../../store/useGameStore';
import { AvatarPreviewSvg } from '../AvatarPreviewSvg';
import { FOCUS_RING, getHudTheme } from '../hud/hudTheme';

/**
 * Upper-right Player Profile, Working Status & Quick Avatar Customization Popover.
 */
export function ProfilePopover() {
  const nickname = useGameStore((s) => s.nickname);
  const avatarPresetId = useGameStore((s) => s.avatarPresetId);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const hasGlasses = useGameStore((s) => s.hasGlasses);
  const hasHeadphones = useGameStore((s) => s.hasHeadphones);
  const workingStatus = useGameStore((s) => s.workingStatus);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const profilePopoverOpen = useGameStore((s) => s.profilePopoverOpen);

  const setProfilePopoverOpen = useGameStore((s) => s.setProfilePopoverOpen);
  const setWorkingStatus = useGameStore((s) => s.setWorkingStatus);
  const setAvatarPresetId = useGameStore((s) => s.setAvatarPresetId);
  const setClothingColorId = useGameStore((s) => s.setClothingColorId);
  const setHasGlasses = useGameStore((s) => s.setHasGlasses);
  const setHasHeadphones = useGameStore((s) => s.setHasHeadphones);
  const returnToWelcome = useGameStore((s) => s.returnToWelcome);

  const activeBadgeId = useEconomyStore((s) => s.profile.activeBadgeId);
  const activeBadge = getAchievementDefinition(activeBadgeId);
  const popoverRef = useRef<HTMLDivElement>(null);
  const theme = getHudTheme(lightingMode);

  useEffect(() => {
    if (!profilePopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-testid="profile-popover-trigger"]')) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        setProfilePopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [profilePopoverOpen, setProfilePopoverOpen]);

  if (!profilePopoverOpen) return null;

  const currentStatus = getWorkingStatusDefinition(workingStatus);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Hồ sơ và tùy chỉnh nhân vật"
      data-testid="profile-popover"
      className={`pointer-events-auto absolute right-0 top-full z-30 mt-2 max-h-[80vh] w-[312px] overflow-y-auto rounded-2xl border p-4 ${theme.panelStrong}`}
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
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: currentStatus.color }}
              />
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
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: st.color }}
                />
                <span className="truncate">{st.labelVi}</span>
              </button>
            );
          })}
        </div>
      </div>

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
                onClick={(e) => {
                  setAvatarPresetId(preset.id);
                  e.currentTarget.blur();
                }}
                className={`flex flex-col items-center rounded-lg border p-1 transition-colors ${FOCUS_RING} ${
                  active
                    ? theme.isDark
                      ? 'border-sky-400 bg-sky-950/80 ring-1 ring-sky-400'
                      : 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                    : theme.subSurface
                }`}
              >
                <AvatarPreviewSvg
                  presetId={preset.id}
                  clothingColorId={preset.defaultShirtId}
                  size={34}
                />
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
                onClick={(e) => {
                  setClothingColorId(color.id);
                  e.currentTarget.blur();
                }}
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
            onClick={(e) => {
              setHasGlasses(!hasGlasses);
              e.currentTarget.blur();
            }}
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
            onClick={(e) => {
              setHasHeadphones(!hasHeadphones);
              e.currentTarget.blur();
            }}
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
          onClick={returnToWelcome}
          className={`flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${theme.subSurface}`}
        >
          <UserRoundCog className="h-3.5 w-3.5" />
          <span>Về màn hình chào mừng</span>
        </button>
      </div>
    </div>
  );
}
