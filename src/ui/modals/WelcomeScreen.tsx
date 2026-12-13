import { BRAND } from '../../kernel/config/brand';
import { loginEmployee, loginGuest } from '../../app/sessionLifecycle';

import { useIdentityStore } from '../../modules/identity';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../../world/config/avatars';
import { AvatarPreviewSvg } from '../shared/AvatarPreviewSvg';
import { BrandLogo } from '../shared/BrandLogo';

const loginTabs = [
  { id: 'guest', label: 'Khách (Guest)' },
  { id: 'employee', label: 'Nhân viên (Employee)' },
] as const;
type LoginTab = (typeof loginTabs)[number]['id'];

const restoringSessionLabel = 'Đang kiểm tra phiên đăng nhập...';

export function WelcomeScreen({
  sessionError = '',
  isRestoringSession = false,
  onRetrySession,
}: {
  sessionError?: string;
  isRestoringSession?: boolean;
  onRetrySession?: () => void;
}) {
  const nickname = useIdentityStore((s) => s.nickname);
  const avatarPresetId = useIdentityStore((s) => s.avatarPresetId);
  const clothingColorId = useIdentityStore((s) => s.clothingColorId);
  const setNickname = useIdentityStore((s) => s.setNickname);
  const setAvatarPresetId = useIdentityStore((s) => s.setAvatarPresetId);
  const setClothingColorId = useIdentityStore((s) => s.setClothingColorId);

  const [activeTab, setActiveTab] = useState<LoginTab>('guest');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [useAccountAvatar, setUseAccountAvatar] = useState(true);
  const [rememberMe, setRememberMe] = useState(true);
  const [showDevAccounts, setShowDevAccounts] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const guestNameInput = useRef<HTMLInputElement>(null);
  const [guestNameInvalid, setGuestNameInvalid] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const displayedError = guestNameInvalid ? null : (errorText ?? sessionError);
  const showLocalDevHelper = import.meta.env?.DEV !== false && import.meta.env?.VITE_RUNTIME_MODE !== 'cloudflare';

  // Preserve initial name-field focus without moving it off the selected tab on activation.
  useEffect(() => {
    guestNameInput.current?.focus();
  }, []);

  const selectTab = (tab: LoginTab) => {
    setActiveTab(tab);
    if (tab === 'employee') setGuestNameInvalid(false);
    setErrorText(null);
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;

    const last = loginTabs.length - 1;
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowLeft':
        nextIndex = index === 0 ? last : index - 1;
        break;
      case 'ArrowRight':
        nextIndex = index === last ? 0 : index + 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = last;
        break;
      default:
        return;
    }

    const nextTab = loginTabs[nextIndex].id;
    const nextButton = event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
      `#welcome-account-tab-${nextTab}`,
    );
    event.preventDefault();
    event.stopPropagation();
    if (nextIndex === index || !nextButton) return;
    nextButton.focus();
    selectTab(nextTab);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isRestoringSession || isSubmitting) return;
    const displayName = nickname.trim();
    if (activeTab === 'guest' && !displayName) {
      setGuestNameInvalid(true);
      setErrorText(null);
      guestNameInput.current?.focus();
      return;
    }
    setIsSubmitting(true);
    setErrorText(null);
    try {
      const result =
        activeTab === 'guest'
          ? await loginGuest(displayName)
          : await loginEmployee(username, password, useAccountAvatar, rememberMe);
      if (result.ok === false) setErrorText(result.errorVi);
    } catch {
      setErrorText('Không thể đăng nhập lúc này. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter') {
      if (event.nativeEvent.isComposing) return;
      event.stopPropagation();
    }
  };

  return (
    <main
      aria-label={`Màn hình chào mừng ${BRAND.name}`}
      className="fixed inset-0 z-20 flex items-center justify-center overflow-y-auto p-4 sm:justify-start sm:p-8 lg:p-12"
      style={{
        background:
          'linear-gradient(105deg, rgba(244, 241, 235, 0.96) 0%, rgba(244, 241, 235, 0.88) 48%, rgba(244, 241, 235, 0.16) 80%, rgba(244, 241, 235, 0) 100%)',
      }}
    >
      <section className="my-auto w-full max-w-[460px] rounded-2xl border border-[#D8BB8E]/80 bg-[#fbfaf7] p-5 shadow-xl sm:p-7">
        <div className="flex items-center gap-3.5">
          <BrandLogo size="lg" decorative />
          <div>
            <h1 className="text-2xl font-bold leading-tight tracking-tight text-slate-900">{BRAND.name}</h1>
            <p className="text-xs font-medium text-slate-500">Gặp gỡ và làm việc trong văn phòng ảo</p>
          </div>
        </div>

        <div
          className="mt-5 grid grid-cols-2 rounded-xl bg-[#eee9e1] p-1"
          role="tablist"
          aria-label="Chọn loại tài khoản"
        >
          {loginTabs.map(({ id, label }, index) => (
            <button
              key={id}
              id={`welcome-account-tab-${id}`}
              type="button"
              role="tab"
              aria-controls={`welcome-account-panel-${id}`}
              aria-selected={activeTab === id}
              tabIndex={activeTab === id ? 0 : -1}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              onClick={(event) => {
                event.currentTarget.focus();
                selectTab(id);
              }}
              className={`min-h-10 rounded-lg px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DF7138] ${activeTab === id ? 'bg-white text-office-action shadow-sm' : 'text-[#626568] hover:text-slate-900'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {loginTabs.map(({ id }) => (
          <div
            key={id}
            id={`welcome-account-panel-${id}`}
            role="tabpanel"
            aria-labelledby={`welcome-account-tab-${id}`}
            hidden={activeTab !== id}
          >
            {activeTab === id && (
              <form onSubmit={handleSubmit} onKeyDown={handleFormKeyDown} className="mt-4 space-y-4">
                {activeTab === 'guest' ? (
                  <div>
                    <label htmlFor="guest-display-name" className="block text-sm font-semibold text-slate-800">
                      Tên hiển thị
                    </label>
                    <input
                      ref={guestNameInput}
                      id="guest-display-name"
                      name="displayName"
                      type="text"
                      maxLength={24}
                      autoComplete="nickname"
                      aria-required="true"
                      aria-invalid={guestNameInvalid || undefined}
                      aria-describedby={guestNameInvalid ? 'guest-display-name-error' : undefined}
                      value={nickname}
                      onChange={(event) => {
                        setNickname(event.target.value);
                        if (guestNameInvalid && event.target.value.trim()) setGuestNameInvalid(false);
                        setErrorText(null);
                      }}
                      placeholder="Ví dụ: Minh Tuấn, Thảo Linh..."
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#DF7138] focus:outline-none focus:ring-2 focus:ring-[#DF7138]/20"
                    />
                    {guestNameInvalid && (
                      <p id="guest-display-name-error" role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                        Vui lòng nhập tên hiển thị.
                      </p>
                    )}
                    <p className="mt-2 rounded-lg border border-[#D8BB8E]/70 bg-[#f6f0e6] px-3 py-2 text-[11px] leading-relaxed text-[#626568]">
                      Khách có thể tham quan, trò chuyện gần và chơi thử. Đăng nhập Nhân viên để dùng công cụ và nhận
                      thưởng.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="employee-username" className="block text-sm font-semibold text-slate-800">
                        Tên đăng nhập
                      </label>
                      <input
                        id="employee-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(event) => {
                          setUsername(event.target.value);
                          setErrorText(null);
                        }}
                        placeholder="Nhập username nhân viên"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#DF7138] focus:outline-none focus:ring-2 focus:ring-[#DF7138]/20"
                      />
                    </div>
                    <div>
                      <label htmlFor="employee-password" className="block text-sm font-semibold text-slate-800">
                        Mật khẩu
                      </label>
                      <input
                        id="employee-password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => {
                          setPassword(event.target.value);
                          setErrorText(null);
                        }}
                        placeholder="Nhập mật khẩu"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#DF7138] focus:outline-none focus:ring-2 focus:ring-[#DF7138]/20"
                      />
                    </div>
                    {showLocalDevHelper && (
                      <>
                        <button
                          type="button"
                          aria-expanded={showDevAccounts}
                          onClick={() => setShowDevAccounts((value) => !value)}
                          className="text-xs font-semibold text-[#a94f25] underline decoration-dotted underline-offset-4"
                        >
                          {showDevAccounts ? 'Ẩn tài khoản thử nghiệm' : 'Hiện tài khoản thử nghiệm local'}
                        </button>
                        {showDevAccounts && (
                          <div className="rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-600">
                            <p className="mb-2 font-semibold text-slate-800">
                              Tài khoản local-dev (chỉ dùng trong môi trường phát triển)
                            </p>
                            <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                              <span>Nhân viên 01</span>
                              <code>minh / minh123</code>
                              <span>Nhân viên 02</span>
                              <code>linh / linh123</code>
                              <span>Admin</span>
                              <code>admin / admin123</code>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {activeTab === 'employee' && (
                  <>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={useAccountAvatar}
                        onChange={(event) => setUseAccountAvatar(event.target.checked)}
                        className="accent-[#DF7138]"
                      />
                      Dùng nhân vật mặc định của tài khoản
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(event) => setRememberMe(event.target.checked)}
                        className="accent-[#DF7138]"
                      />
                      Ghi nhớ đăng nhập (tối đa 7 ngày)
                    </label>
                  </>
                )}
                {(activeTab === 'guest' || !useAccountAvatar) && (
                  <details
                    open={activeTab === 'employee' || undefined}
                    className="space-y-3 rounded-xl border border-office-border p-3"
                  >
                    <summary className="cursor-pointer text-sm font-semibold text-office-ink">
                      Tùy chỉnh nhân vật
                    </summary>
                    <div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-semibold text-slate-800">Chọn nhân vật</span>
                        <span className="text-xs text-slate-500">
                          {AVATAR_PRESETS.find((preset) => preset.id === avatarPresetId)?.roleVi}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(54px,1fr))] gap-2">
                        {AVATAR_PRESETS.map((preset) => {
                          const selected = preset.id === avatarPresetId;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-label={`Chọn ${preset.nameVi} - ${preset.roleVi}`}
                              aria-pressed={selected}
                              onClick={() => setAvatarPresetId(preset.id)}
                              className={`flex flex-col items-center rounded-xl border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DF7138] ${selected ? 'border-[#DF7138] bg-[#fff2eb]' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`}
                            >
                              <AvatarPreviewSvg
                                presetId={preset.id}
                                clothingColorId={selected ? clothingColorId : preset.defaultShirtId}
                                size={42}
                              />
                              <span className="mt-1 whitespace-nowrap text-[10px] font-medium text-slate-700">
                                {preset.nameVi.replace('Nhân viên ', 'Mẫu ')}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-semibold text-slate-800">Màu trang phục</span>
                        <span className="text-xs text-slate-500">
                          {CLOTHING_COLORS.find((color) => color.id === clothingColorId)?.nameVi}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2.5">
                        {CLOTHING_COLORS.map((color) => {
                          const selected = color.id === clothingColorId;
                          return (
                            <button
                              key={color.id}
                              type="button"
                              aria-label={`Chọn màu áo ${color.nameVi}`}
                              aria-pressed={selected}
                              onClick={() => setClothingColorId(color.id)}
                              className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DF7138] ${selected ? 'scale-105 border-slate-900' : 'border-transparent hover:scale-105'}`}
                              style={{ backgroundColor: color.primary }}
                            >
                              {selected && <span className="h-2.5 w-2.5 rounded-sm bg-white" aria-hidden="true" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </details>
                )}

                {displayedError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {displayedError}
                  </p>
                )}

                <p role="status" className="sr-only">
                  {isRestoringSession ? restoringSessionLabel : ''}
                </p>
                {onRetrySession && (
                  <button
                    type="button"
                    disabled={isRestoringSession || isSubmitting}
                    onClick={onRetrySession}
                    className="w-full rounded-xl border border-[#a74a2c] px-5 py-3 text-sm font-bold text-[#943f24] hover:bg-[#fff2eb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DF7138] focus-visible:ring-offset-2 disabled:opacity-60"
                  >
                    Thử khôi phục phiên
                  </button>
                )}
                <button
                  type="submit"
                  data-start="true"
                  disabled={isRestoringSession || isSubmitting}
                  className="w-full rounded-xl bg-office-action px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-office-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DF7138] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
                >
                  {isRestoringSession
                    ? restoringSessionLabel
                    : isSubmitting
                      ? 'Đang đăng nhập...'
                      : activeTab === 'guest'
                        ? 'Vào văn phòng với tư cách Khách'
                        : 'Đăng nhập Nhân viên'}
                </button>
              </form>
            )}
          </div>
        ))}

        <p className="mt-4 text-center text-[11px] text-slate-500">
          WASD Di chuyển · E Ngồi/Tương tác · Enter Chat · 1–4 Thanh nhanh
        </p>
      </section>
    </main>
  );
}
