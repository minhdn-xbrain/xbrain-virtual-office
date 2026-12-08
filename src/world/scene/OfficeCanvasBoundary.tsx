import { Component, type ReactNode } from 'react';
import { OfficeGraphicsStatusLayer } from './OfficeGraphicsStatusLayer';

interface OfficeCanvasBoundaryProps {
  children: ReactNode;
  isTitleScreen: boolean;
}

export class OfficeCanvasBoundary extends Component<OfficeCanvasBoundaryProps, { unavailable: boolean }> {
  state = { unavailable: false };

  static getDerivedStateFromError(error: unknown) {
    // R3F forwards renderer startup errors and unrelated scene exceptions through the same Canvas boundary.
    if (
      error instanceof Error &&
      (error.message === 'THREE.WebGLRenderer: Error creating WebGL context.' ||
        error.message === 'THREE.WebGLRenderer: Error creating WebGL context with your selected attributes.')
    ) {
      return { unavailable: true };
    }
    throw error;
  }

  private retry = () => this.setState({ unavailable: false });

  render() {
    if (!this.state.unavailable) return this.props.children;
    if (this.props.isTitleScreen) return null;

    return (
      <OfficeGraphicsStatusLayer>
        <div className="flex max-w-[18rem] items-center gap-2 md:block md:max-w-none">
          <div role="alert">
            <h2 className="text-sm font-bold text-slate-900 md:text-lg">Không thể hiển thị văn phòng 3D</h2>
            <p className="mt-1 text-xs text-slate-600 md:mt-2 md:text-sm">
              Hãy bật tăng tốc đồ họa hoặc dùng trình duyệt hỗ trợ WebGL 2.
            </p>
          </div>
          <button
            type="button"
            aria-label="Thử lại đồ họa 3D"
            onClick={this.retry}
            className="pointer-events-auto shrink-0 rounded-lg bg-slate-900 px-2 py-1.5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 md:mt-4 md:px-4 md:py-2"
          >
            Thử lại<span className="hidden md:inline"> đồ họa 3D</span>
          </button>
        </div>
      </OfficeGraphicsStatusLayer>
    );
  }
}
