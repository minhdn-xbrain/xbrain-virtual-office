import { EMOTE_DURATIONS } from '../../kernel/types/social';
import type { AvatarPreset, ClothingColorOption } from '../../kernel/types/identity';
import type { EmoteDefinition } from '../../kernel/types/social';

export const CLOTHING_COLORS: ClothingColorOption[] = [
  { id: 'sky', nameVi: 'Xanh dương', primary: '#4a7eb8', accent: '#365f8d' },
  { id: 'sage', nameVi: 'Xanh lá dịu', primary: '#568c72', accent: '#3d6954' },
  { id: 'sand', nameVi: 'Be ấm', primary: '#c5a47e', accent: '#9e7e59' },
  { id: 'coral', nameVi: 'Cam đất', primary: '#d16d4c', accent: '#a84f32' },
  { id: 'slate', nameVi: 'Xám than', primary: '#4b5563', accent: '#333a45' },
  { id: 'plum', nameVi: 'Tím trầm', primary: '#7a6394', accent: '#5a4670' },
];

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'minh',
    nameVi: 'Nhân viên 01',
    roleVi: 'Kỹ sư phần mềm',
    skinColor: '#f1c7a6',
    hairColor: '#232023',
    hairStyle: 'short',
    pantsColor: '#364152',
    shoeColor: '#27272a',
    hasGlasses: true,
    hasTie: false,
    defaultShirtId: 'sky',
  },
  {
    id: 'linh',
    nameVi: 'Nhân viên 02',
    roleVi: 'Thiết kế sản phẩm',
    skinColor: '#f5d1b4',
    hairColor: '#3d281f',
    hairStyle: 'bob',
    pantsColor: '#475569',
    shoeColor: '#44332a',
    hasGlasses: false,
    hasTie: false,
    defaultShirtId: 'sage',
  },
  {
    id: 'huy',
    nameVi: 'Nhân viên 03',
    roleVi: 'Quản lý dự án',
    skinColor: '#e2b28b',
    hairColor: '#1f1e24',
    hairStyle: 'parted',
    pantsColor: '#2d3544',
    shoeColor: '#1f1c1b',
    hasGlasses: false,
    hasTie: true,
    defaultShirtId: 'slate',
  },
  {
    id: 'thao',
    nameVi: 'Nhân viên 04',
    roleVi: 'Nhân sự & Văn hóa',
    skinColor: '#f0c4a0',
    hairColor: '#543527',
    hairStyle: 'bun',
    pantsColor: '#5b524a',
    shoeColor: '#3d2e26',
    hasGlasses: true,
    hasTie: false,
    defaultShirtId: 'coral',
  },
  {
    id: 'nam',
    nameVi: 'Nhân viên 05',
    roleVi: 'Sáng tạo nội dung',
    skinColor: '#d9a47c',
    hairColor: '#29221d',
    hairStyle: 'curly',
    pantsColor: '#3d4c5c',
    shoeColor: '#2a2d34',
    hasGlasses: false,
    hasTie: false,
    defaultShirtId: 'sand',
  },
];

export const EMOTES: EmoteDefinition[] = [
  {
    type: 'wave',
    icon: '👋',
    duration: EMOTE_DURATIONS.wave,
    key: '1',
    labelVi: 'Vẫy tay chào',
    shortVi: 'Vẫy tay',
    accentColor: '#3b82f6',
  },
  {
    type: 'happy',
    icon: '😊',
    duration: EMOTE_DURATIONS.happy,
    key: '2',
    labelVi: 'Vui vẻ',
    shortVi: 'Vui vẻ',
    accentColor: '#f59e0b',
  },
  {
    type: 'clap',
    icon: '👏',
    duration: EMOTE_DURATIONS.clap,
    key: '3',
    labelVi: 'Vỗ tay',
    shortVi: 'Vỗ tay',
    accentColor: '#10b981',
  },
  {
    type: 'thumbsup',
    icon: '👍',
    duration: EMOTE_DURATIONS.thumbsup,
    key: '4',
    labelVi: 'Tuyệt vời',
    shortVi: 'Thích',
    accentColor: '#6366f1',
  },
  {
    type: 'heart',
    key: '5',
    icon: '♥',
    duration: EMOTE_DURATIONS.heart,
    labelVi: 'Gửi trái tim',
    shortVi: 'Trái tim',
    accentColor: '#e11d48',
  },
  {
    type: 'laugh',
    key: '6',
    icon: '😄',
    duration: EMOTE_DURATIONS.laugh,
    labelVi: 'Cười lớn',
    shortVi: 'Cười',
    accentColor: '#d97706',
  },
  {
    type: 'celebrate',
    key: '7',
    icon: '🎉',
    duration: EMOTE_DURATIONS.celebrate,
    labelVi: 'Ăn mừng',
    shortVi: 'Ăn mừng',
    accentColor: '#7c3aed',
  },
  {
    type: 'think',
    key: '8',
    icon: '🤔',
    duration: EMOTE_DURATIONS.think,
    labelVi: 'Suy nghĩ',
    shortVi: 'Suy nghĩ',
    accentColor: '#0891b2',
  },
];

export const PREMIUM_CLOTHING_COLORS: ClothingColorOption[] = [
  { id: 'emerald', nameVi: 'Xanh ngọc lục bảo', primary: '#10b981', accent: '#047857' },
  { id: 'crimson', nameVi: 'Đỏ đô nổi bật', primary: '#b91c1c', accent: '#7f1d1d' },
  { id: 'indigo', nameVi: 'Chàm công nghệ', primary: '#4f46e5', accent: '#3730a3' },
  { id: 'ochre', nameVi: 'Vàng mù tạt', primary: '#d97706', accent: '#92400e' },
  { id: 'charcoal', nameVi: 'Đen tối giản', primary: '#1e293b', accent: '#0f172a' },
];

export function getAvatarPresetById(id: string): AvatarPreset {
  return AVATAR_PRESETS.find((p) => p.id === id) ?? AVATAR_PRESETS[0];
}

export function getClothingColorById(id: string): ClothingColorOption {
  return (
    CLOTHING_COLORS.find((c) => c.id === id) ?? PREMIUM_CLOTHING_COLORS.find((c) => c.id === id) ?? CLOTHING_COLORS[0]
  );
}
