import type { InputCategory, KeyBindingDefinition, MouseControlDocumentation } from './inputTypes';

export const INPUT_CATEGORY_LABELS_VI: Record<InputCategory, string> = {
  movement: 'Di chuyển',
  interaction: 'Tương tác thế giới',
  camera: 'Điều khiển góc nhìn',
  social: 'Giao tiếp & Biểu cảm',
  interface: 'Giao diện & Hệ thống',
};

export const INPUT_CATEGORY_ORDER: readonly InputCategory[] = [
  'movement',
  'interaction',
  'camera',
  'social',
  'interface',
] as const;

/**
 * Single source of truth for XBrain Office keyboard shortcuts.
 * Controls Help UI and InputManager both read from this registry.
 *
 * Deliberate exclusions:
 * - No F5 camera binding (browser reload).
 * - No Space jump binding (office social game).
 */
export const DEFAULT_KEY_BINDINGS: readonly KeyBindingDefinition[] = [
  {
    id: 'move-forward',
    command: 'move-forward',
    keys: ['w', 'arrowup'],
    displayKeyVi: 'W / ↑',
    labelVi: 'Đi lên',
    descriptionVi: 'Di chuyển nhân vật tiến lên theo hướng camera hiện tại',
    category: 'movement',
    contexts: ['world'],
    holdable: true,
    preventDefault: true,
    allowShift: true,
  },
  {
    id: 'move-backward',
    command: 'move-backward',
    keys: ['s', 'arrowdown'],
    displayKeyVi: 'S / ↓',
    labelVi: 'Đi xuống',
    descriptionVi: 'Di chuyển nhân vật lùi lại theo hướng camera hiện tại',
    category: 'movement',
    contexts: ['world'],
    holdable: true,
    preventDefault: true,
    allowShift: true,
  },
  {
    id: 'move-left',
    command: 'move-left',
    keys: ['a', 'arrowleft'],
    displayKeyVi: 'A / ←',
    labelVi: 'Sang trái',
    descriptionVi: 'Di chuyển nhân vật sang trái theo hướng camera hiện tại',
    category: 'movement',
    contexts: ['world'],
    holdable: true,
    preventDefault: true,
    allowShift: true,
  },
  {
    id: 'move-right',
    command: 'move-right',
    keys: ['d', 'arrowright'],
    displayKeyVi: 'D / →',
    labelVi: 'Sang phải',
    descriptionVi: 'Di chuyển nhân vật sang phải theo hướng camera hiện tại',
    category: 'movement',
    contexts: ['world'],
    holdable: true,
    preventDefault: true,
    allowShift: true,
  },
  {
    id: 'interact-context',
    command: 'interact-context',
    keys: ['e'],
    displayKeyVi: 'E',
    labelVi: 'Tương tác ngữ cảnh',
    descriptionVi: 'Ngồi/đứng dậy, lấy hoặc đặt laptop/cà phê, bật đèn bàn, mở bảng tin hoặc trò chơi',
    category: 'interaction',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'camera-cycle',
    command: 'camera-cycle',
    keys: ['v'],
    displayKeyVi: 'V',
    labelVi: 'Đổi góc nhìn',
    descriptionVi: 'Chuyển vòng giữa Góc nhìn Isometric, Góc nhìn thứ 3 và Góc nhìn thứ nhất',
    category: 'camera',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'camera-rotate-left',
    command: 'camera-rotate-left',
    keys: ['q'],
    displayKeyVi: 'Q',
    labelVi: 'Xoay camera trái',
    descriptionVi: 'Giữ phím Q để xoay góc nhìn văn phòng sang trái',
    category: 'camera',
    contexts: ['world'],
    holdable: true,
    preventDefault: true,
  },
  {
    id: 'camera-rotate-right',
    command: 'camera-rotate-right',
    keys: ['r'],
    displayKeyVi: 'R',
    labelVi: 'Xoay camera phải',
    descriptionVi: 'Giữ phím R để xoay góc nhìn văn phòng sang phải',
    category: 'camera',
    contexts: ['world'],
    holdable: true,
    preventDefault: true,
  },
  {
    id: 'open-chat',
    command: 'open-chat',
    keys: ['enter'],
    displayKeyVi: 'Enter',
    labelVi: 'Mở khung trò chuyện',
    descriptionVi: 'Mở ô nhập tin nhắn gần (7m) hoặc Phòng họp A03; nhấn Enter lần nữa để gửi',
    category: 'social',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'hotbar-1',
    command: 'hotbar-1',
    keys: ['1'],
    codes: ['Digit1'],
    displayKeyVi: '1',
    labelVi: 'Thanh nhanh: Ô 1',
    descriptionVi: 'Chọn hoặc cất vật phẩm ở ô 1 trên thanh nhanh',
    category: 'interface',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'hotbar-2',
    command: 'hotbar-2',
    keys: ['2'],
    codes: ['Digit2'],
    displayKeyVi: '2',
    labelVi: 'Thanh nhanh: Ô 2',
    descriptionVi: 'Chọn hoặc cất vật phẩm ở ô 2 trên thanh nhanh',
    category: 'interface',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'hotbar-3',
    command: 'hotbar-3',
    keys: ['3'],
    codes: ['Digit3'],
    displayKeyVi: '3',
    labelVi: 'Thanh nhanh: Ô 3',
    descriptionVi: 'Chọn hoặc cất vật phẩm ở ô 3 trên thanh nhanh',
    category: 'interface',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'hotbar-4',
    command: 'hotbar-4',
    keys: ['4'],
    codes: ['Digit4'],
    displayKeyVi: '4',
    labelVi: 'Thanh nhanh: Ô 4',
    descriptionVi: 'Chọn hoặc cất vật phẩm ở ô 4 trên thanh nhanh',
    category: 'interface',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'open-inventory',
    command: 'open-inventory',
    keys: ['i'],
    displayKeyVi: 'I',
    labelVi: 'Mở Kho đồ',
    descriptionVi: 'Mở thẳng tab Kho đồ trong Cửa hàng & Kho đồ Văn phòng',
    category: 'interface',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'toggle-build-mode',
    command: 'toggle-build-mode',
    keys: ['b'],
    displayKeyVi: 'B',
    labelVi: 'Chế độ Xây dựng',
    descriptionVi: 'Bật/tắt chế độ đặt, di chuyển, xoay và gỡ vật thể trong khu vực cho phép',
    category: 'interaction',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'build-rotate',
    command: 'build-rotate',
    keys: ['t'],
    displayKeyVi: 'R / T',
    labelVi: 'Xoay vật thể (Xây dựng)',
    descriptionVi: 'Nhấn R hoặc T để xoay 90° bản xem trước hoặc vật thể đang chọn trong chế độ Xây dựng',
    category: 'interaction',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
  },
  {
    id: 'open-controls-help',
    command: 'open-controls-help',
    keys: ['?'],
    displayKeyVi: '?',
    labelVi: 'Hướng dẫn điều khiển',
    descriptionVi: 'Mở bảng tra cứu phím tắt và thao tác chuột',
    category: 'interface',
    contexts: ['world'],
    holdable: false,
    preventDefault: true,
    allowShift: true,
  },
  {
    id: 'escape',
    command: 'escape',
    keys: ['escape'],
    displayKeyVi: 'Esc',
    labelVi: 'Đóng lớp giao diện trên cùng',
    descriptionVi: 'Đóng tuần tự từng lớp hộp thoại, cửa sổ bật lên hoặc khung trò chuyện',
    category: 'interface',
    contexts: ['modal', 'minigame', 'chat', 'text-input', 'popover', 'world'],
    holdable: false,
    preventDefault: true,
  },
] as const;

export const MOUSE_CONTROL_DOCS: readonly MouseControlDocumentation[] = [
  {
    id: 'mouse-floor-walk',
    inputVi: 'Nhấn chuột trái (Sàn)',
    labelVi: 'Đi tới điểm đã chọn',
    descriptionVi: 'Tự động tìm đường A* đến vị trí nhấn trên sàn văn phòng',
    category: 'movement',
  },
  {
    id: 'mouse-world-interact',
    inputVi: 'Nhấn chuột trái (Vật thể)',
    labelVi: 'Tương tác trực tiếp',
    descriptionVi: 'Tiến tới và ngồi ghế, bật đèn bàn, pha cà phê, mở bảng tin, máy game hoặc bàn làm việc',
    category: 'interaction',
  },
  {
    id: 'mouse-npc-gift',
    inputVi: 'Nhấn vào đồng nghiệp',
    labelVi: 'Xem hồ sơ & Tặng quà',
    descriptionVi: 'Mở thẻ đồng nghiệp để Vẫy tay, Tới gần hoặc Tặng quà trong kho',
    category: 'social',
  },
  {
    id: 'mouse-shift-drag',
    inputVi: 'Shift + Kéo chuột trái',
    labelVi: 'Xoay camera (Trackpad)',
    descriptionVi: 'Xoay góc nhìn mượt mà bằng chuột trái hoặc bàn di cảm ứng',
    category: 'camera',
  },
  {
    id: 'mouse-right-drag',
    inputVi: 'Kéo chuột phải',
    labelVi: 'Xoay camera truyền thống',
    descriptionVi: 'Giữ chuột phải và kéo trên màn hình 3D để xoay góc nhìn',
    category: 'camera',
  },
  {
    id: 'mouse-wheel-hotbar',
    inputVi: 'Cuộn chuột (Trên 3D)',
    labelVi: 'Chuyển ô thanh nhanh',
    descriptionVi: 'Cuộn lên/xuống trên màn hình 3D để chuyển nhanh giữa 4 ô thanh công cụ',
    category: 'interface',
  },
  {
    id: 'mouse-wheel-zoom',
    inputVi: 'Shift + Cuộn chuột (Trên 3D)',
    labelVi: 'Thu phóng góc nhìn',
    descriptionVi: 'Giữ Shift và cuộn chuột để phóng to/thu nhỏ Isometric hoặc chỉnh khoảng cách góc nhìn thứ 3',
    category: 'camera',
  },
] as const;

/**
 * Groups keyboard bindings cleanly for the Controls Help UI so movement keys
 * and number-key emotes read concisely while staying 100% derived from DEFAULT_KEY_BINDINGS.
 */
export interface ControlsHelpRow {
  id: string;
  inputVi: string;
  labelVi: string;
  descriptionVi: string;
  category: InputCategory;
}

export function buildControlsHelpRows(
  bindings: readonly KeyBindingDefinition[] = DEFAULT_KEY_BINDINGS,
  mouseDocs: readonly MouseControlDocumentation[] = MOUSE_CONTROL_DOCS,
): Record<InputCategory, ControlsHelpRow[]> {
  const grouped: Record<InputCategory, ControlsHelpRow[]> = {
    movement: [],
    interaction: [],
    camera: [],
    social: [],
    interface: [],
  };

  const hasMoveGroup =
    bindings.some((b) => b.command === 'move-forward') &&
    bindings.some((b) => b.command === 'move-backward') &&
    bindings.some((b) => b.command === 'move-left') &&
    bindings.some((b) => b.command === 'move-right');

  if (hasMoveGroup) {
    grouped.movement.push({
      id: 'group-movement-keys',
      inputVi: 'W A S D / Mũi tên',
      labelVi: 'Di chuyển nhân vật',
      descriptionVi:
        'Đi theo hướng góc nhìn hiện tại và hủy đường đi tự động. Với bố cục bàn phím khác QWERTY, dùng các phím mũi tên.',
      category: 'movement',
    });
  }

  const hasHotbarGroup =
    bindings.some((b) => b.command === 'hotbar-1') && bindings.some((b) => b.command === 'hotbar-4');

  const hasQrGroup =
    bindings.some((b) => b.command === 'camera-rotate-left') &&
    bindings.some((b) => b.command === 'camera-rotate-right');

  for (const b of bindings) {
    if (
      hasMoveGroup &&
      (b.command === 'move-forward' ||
        b.command === 'move-backward' ||
        b.command === 'move-left' ||
        b.command === 'move-right')
    ) {
      continue;
    }
    if (
      hasHotbarGroup &&
      (b.command === 'hotbar-1' || b.command === 'hotbar-2' || b.command === 'hotbar-3' || b.command === 'hotbar-4')
    ) {
      continue;
    }
    if (hasQrGroup && (b.command === 'camera-rotate-left' || b.command === 'camera-rotate-right')) {
      continue;
    }

    grouped[b.category].push({
      id: b.id,
      inputVi: b.displayKeyVi,
      labelVi: b.labelVi,
      descriptionVi: b.descriptionVi,
      category: b.category,
    });
  }

  if (hasQrGroup) {
    grouped.camera.push({
      id: 'group-camera-qr',
      inputVi: 'Q / R',
      labelVi: 'Xoay camera trái / phải',
      descriptionVi: 'Giữ Q hoặc R để xoay góc nhìn mượt mà quanh nhân vật',
      category: 'camera',
    });
  }

  if (hasHotbarGroup) {
    grouped.interface.unshift({
      id: 'group-hotbar-shortcuts',
      inputVi: '1 – 4',
      labelVi: 'Thanh nhanh (Ô 1–4)',
      descriptionVi: 'Chọn hoặc nhấn lại phím đang chọn để cất vật phẩm trên thanh nhanh',
      category: 'interface',
    });
  }

  for (const m of mouseDocs) {
    grouped[m.category].push({
      id: m.id,
      inputVi: m.inputVi,
      labelVi: m.labelVi,
      descriptionVi: m.descriptionVi,
      category: m.category,
    });
  }

  return grouped;
}
