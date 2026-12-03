import type { SeasonalEventId } from '../../../../kernel/types/activity';
import type { SeasonalEventDefinition } from './types';

export const SEASONAL_EVENTS: readonly SeasonalEventDefinition[] = [
  {
    id: 'normal',
    nameVi: 'Ngày thường',
    descriptionVi: 'Không khí làm việc ấm cúng, gọn gàng thường ngày tại văn phòng.',
    accentColor: '#3b82f6',
    bannerTextVi: 'Văn phòng làm việc hiện đại · Chúc một ngày hiệu quả!',
  },
  {
    id: 'tet',
    nameVi: 'Tết Nguyên Đán',
    descriptionVi: 'Đèn lồng đỏ, hoa mai vàng và không khí xuân rộn ràng khắp A01–A06.',
    accentColor: '#dc2626',
    bannerTextVi: 'Chúc Mừng Năm Mới · An Khang Thịnh Vượng!',
  },
  {
    id: 'christmas',
    nameVi: 'Giáng Sinh',
    descriptionVi: 'Cây thông Noel lung linh, vòng nguyệt quế và quà tặng mùa lễ hội.',
    accentColor: '#15803d',
    bannerTextVi: 'Giáng Sinh An Lành · Ấm áp cùng đồng nghiệp!',
  },
  {
    id: 'birthday',
    nameVi: 'Sinh nhật Công ty',
    descriptionVi: 'Cờ dây rực rỡ, hộp quà và tiệc mừng sinh nhật toàn công ty.',
    accentColor: '#7c3aed',
    bannerTextVi: 'Chúc Mừng Sinh Nhật Công Ty · Bứt phá vươn xa!',
  },
] as const;

export function getSeasonalEventDefinition(id: SeasonalEventId): SeasonalEventDefinition {
  return SEASONAL_EVENTS.find((e) => e.id === id) ?? SEASONAL_EVENTS[0];
}
