import { createRoot } from 'react-dom/client';
import { BRAND } from './kernel/config/brand';
import { BrandLogo } from './ui/shared/BrandLogo';
import './index.css';

const root = createRoot(document.getElementById('root')!);

// Use the display's short edge so rotation and laptop window resizing do not change device support.
const isPhone = navigator.maxTouchPoints > 0 && Math.min(window.screen.width, window.screen.height) < 640;

if (isPhone) {
  root.render(
    <main className="grid min-h-dvh place-items-center bg-[#f4efe6] px-4 py-8 text-slate-900">
      <div className="w-full max-w-sm rounded-2xl border border-[#dcd4c7] bg-[#fbfaf7] p-6 shadow-lg">
        <div className="mb-5 flex items-center gap-3">
          <BrandLogo size="lg" decorative />
          <p className="text-lg font-bold">{BRAND.name}</p>
        </div>
        <h1 className="text-xl font-bold">tạm thời chưa hỗ trợ</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Vui lòng tiếp tục trên máy tính hoặc máy tính bảng.
        </p>
      </div>
    </main>,
  );
} else {
  root.render(
    <main className="grid min-h-dvh place-items-center bg-[#f4efe6] p-4 text-slate-900">
      <p role="status">Đang tải văn phòng…</p>
    </main>,
  );
  void Promise.all([import('./app/AppShell'), import('./app/bootstrap')])
    .then(([{ default: AppShell }, { bootstrapOffice }]) => {
      bootstrapOffice();
      root.render(<AppShell />);
    })
    .catch(() => {
      root.render(
        <main className="grid min-h-dvh place-items-center bg-[#f4efe6] p-4 text-slate-900">
          <section className="w-full max-w-sm rounded-2xl border border-[#dcd4c7] bg-[#fbfaf7] p-6 shadow-lg">
            <div role="alert">
              <h1 className="text-lg font-bold">Không thể tải văn phòng</h1>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-11 rounded-lg bg-[#223042] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#223042]"
            >
              Tải lại văn phòng
            </button>
          </section>
        </main>,
      );
    });
}
