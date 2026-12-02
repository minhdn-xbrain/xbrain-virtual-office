import { useState, type FormEvent } from 'react';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../config/avatars';
import { useGameStore } from '../store/useGameStore';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';

export function WelcomeScreen() {
  const nickname = useGameStore((s) => s.nickname);
  const avatarPresetId = useGameStore((s) => s.avatarPresetId);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const setNickname = useGameStore((s) => s.setNickname);
  const setAvatarPresetId = useGameStore((s) => s.setAvatarPresetId);
  const setClothingColorId = useGameStore((s) => s.setClothingColorId);
  const enterOffice = useGameStore((s) => s.enterOffice);

  const [errorText, setErrorText] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const ok = enterOffice();
    if (!ok) {
      setErrorText('Vui lòng nhập tên hiển thị trước khi vào văn phòng.');
    } else {
      setErrorText(null);
    }
  };

  return (
    <main
      aria-label="Màn hình chào mừng Virtual Office"
      className="fixed inset-0 z-20 flex items-center justify-center p-4 sm:justify-start sm:p-8 lg:p-12"
      style={{
        background:
          'linear-gradient(105deg, rgba(244, 241, 235, 0.94) 0%, rgba(244, 241, 235, 0.84) 44%, rgba(244, 241, 235, 0.14) 76%, rgba(244, 241, 235, 0) 100%)',
      }}
    >
      <section className="w-full max-w-[440px] rounded-2xl border border-stone-300/90 bg-[#fbfaf7] p-6 shadow-xl sm:p-7">
        {/* Custom Voxel Architectural Emblem & Brand Title */}
        <div className="flex items-center gap-3.5">
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="44" height="44" rx="10" fill="#223042" />
            {/* Isometric Voxel Cube Office Mark */}
            <polygon points="22,8 34,15 22,22 10,15" fill="#e5c79e" />
            <polygon points="10,15 22,22 22,36 10,29" fill="#5e8cb8" />
            <polygon points="34,15 22,22 22,36 34,29" fill="#3a648c" />
            <polygon points="22,13 27,16 22,19 17,16" fill="#223042" />
          </svg>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 leading-tight">
              Virtual Office
            </h1>
            <p className="text-xs font-medium text-slate-500">
              Văn phòng ảo Voxel 3D · Phiên bản trải nghiệm nội bộ
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Nickname Input */}
          <div>
            <label
              htmlFor="nickname-input"
              className="block text-sm font-semibold text-slate-800"
            >
              Tên hiển thị của bạn
            </label>
            <input
              id="nickname-input"
              name="nickname"
              type="text"
              autoFocus
              maxLength={24}
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                if (errorText) setErrorText(null);
              }}
              placeholder="Ví dụ: Minh Tuấn, Thảo Linh..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {errorText && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
                {errorText}
              </p>
            )}
          </div>

          {/* 5 Preset Voxel Avatars */}
          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-slate-800">
                Chọn nhân vật
              </span>
              <span className="text-xs text-slate-500">
                {AVATAR_PRESETS.find((p) => p.id === avatarPresetId)?.roleVi}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-2">
              {AVATAR_PRESETS.map((preset) => {
                const selected = preset.id === avatarPresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`Chọn ${preset.nameVi} - ${preset.roleVi}`}
                    aria-pressed={selected}
                    onClick={() => setAvatarPresetId(preset.id)}
                    className={`flex flex-col items-center rounded-xl border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      selected
                        ? 'border-blue-600 bg-blue-50/90'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <AvatarPreviewSvg
                      presetId={preset.id}
                      clothingColorId={selected ? clothingColorId : preset.defaultShirtId}
                      size={46}
                    />
                    <span className="mt-1 text-[11px] font-medium text-slate-700 whitespace-nowrap">
                      {preset.nameVi.replace('Nhân viên ', 'Mẫu ')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Business Casual Clothing Color Selector */}
          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-slate-800">
                Màu trang phục
              </span>
              <span className="text-xs text-slate-500">
                {CLOTHING_COLORS.find((c) => c.id === clothingColorId)?.nameVi}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2.5">
              {CLOTHING_COLORS.map((color) => {
                const selected = color.id === clothingColorId;
                return (
                  <button
                    key={color.id}
                    type="button"
                    aria-label={`Chọn màu áo ${color.nameVi}`}
                    aria-pressed={selected}
                    onClick={() => setClothingColorId(color.id)}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      selected
                        ? 'scale-105 border-slate-900'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: color.primary }}
                  >
                    {selected && (
                      <span className="h-2.5 w-2.5 rounded-sm bg-white" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Enter CTA */}
          <button
            type="submit"
            data-start="true"
            className="w-full rounded-xl bg-[#223042] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#192433] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            Vào Văn Phòng
          </button>
        </form>

        {/* Quiet Single-Line Control Hint */}
        <p className="mt-4 text-center text-[11px] text-slate-500 whitespace-nowrap">
          WASD Di chuyển · E Ngồi/Đứng · Enter Chat · 1–4 Biểu cảm
        </p>
      </section>
    </main>
  );
}
