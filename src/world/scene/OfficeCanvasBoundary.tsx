import { Component, type ReactNode } from 'react';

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
      <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
        <div className="max-w-sm rounded-2xl border border-slate-300 bg-white p-6 shadow-lg">
          <div role="alert">
            <h2 className="text-lg font-bold text-slate-900">Không thể hiển thị văn phòng 3D</h2>
            <p className="mt-2 text-sm text-slate-600">
              Trình duyệt chưa khởi động được WebGL 2. Hãy bật tính năng tăng tốc đồ họa trong cài đặt trình duyệt rồi
              thử lại, hoặc mở văn phòng bằng trình duyệt hỗ trợ WebGL 2.
            </p>
          </div>
          <button
            type="button"
            onClick={this.retry}
            className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Thử lại đồ họa 3D
          </button>
        </div>
      </div>
    );
  }
}
