import type { SeasonalEventId } from '../../../kernel/types/activity';
import type { InventoryEntry } from '../../../kernel/types/inventory';

export interface CollectionDefinition {
  id: string;
  nameVi: string;
  descriptionVi: string;
  theme: string;
  reward: number;
  itemIds: readonly string[];
  optionalIds?: readonly string[];
  seasonalEventId?: SeasonalEventId;
  availability: 'always' | 'seasonal-items';
  lifecycle: 'active' | 'retired';
}

export const OFFICE_COLLECTIONS: readonly CollectionDefinition[] = [
  {
    id: 'desk-garden',
    nameVi: 'Vườn trên bàn',
    descriptionVi: 'Một góc làm việc xanh.',
    theme: 'Văn phòng Zen',
    availability: 'always',
    lifecycle: 'active',
    reward: 65,
    itemIds: ['decor-cactus-mini', 'decor-bonsai-zen', 'decor-monstera-mini'],
    optionalIds: ['decor-mug-matcha'],
  },
  {
    id: 'pet-accessory-set',
    nameVi: 'Phụ kiện cho thú cưng',
    descriptionVi: 'Đủ phụ kiện cho những người bạn nhỏ.',
    theme: 'Pet Lovers',
    availability: 'always',
    lifecycle: 'active',
    reward: 80,
    itemIds: ['acc-red-bow', 'acc-sunglasses', 'acc-party-hat', 'acc-blue-scarf', 'acc-gold-bell'],
  },
  {
    id: 'tet-decoration-set',
    nameVi: 'Đón Tết',
    descriptionVi: 'Ba món trang trí cho ngày đầu năm.',
    theme: 'Theo mùa',
    availability: 'seasonal-items',
    lifecycle: 'active',
    reward: 100,
    itemIds: ['seasonal-tet-lantern', 'seasonal-tet-peach', 'seasonal-tet-apricot'],
  },
  {
    id: 'cyber-office',
    nameVi: 'Cyber Office',
    descriptionVi: 'Robot, đèn và âm thanh cho bàn làm việc.',
    theme: 'Công nghệ',
    availability: 'always',
    lifecycle: 'active',
    reward: 90,
    itemIds: ['decor-robot-blue', 'decor-lamp-nordic-white', 'decor-mini-speaker'],
  },
  {
    id: 'pet-lovers',
    nameVi: 'Bạn nhỏ văn phòng',
    descriptionVi: 'Bộ thú cưng đồng hành.',
    theme: 'Pet Lovers',
    availability: 'always',
    lifecycle: 'active',
    reward: 110,
    itemIds: ['pet-corgi-gold', 'pet-cat-tabby', 'pet-shiba-red'],
    optionalIds: ['pet-duck-plush', 'pet-cat-calico'],
  },
  {
    id: 'golden-office',
    nameVi: 'Bộ sưu tập ánh vàng',
    descriptionVi: 'Những món ánh vàng ấm.',
    theme: 'Golden Collection',
    availability: 'always',
    lifecycle: 'active',
    reward: 100,
    itemIds: ['decor-robot-gold', 'acc-gold-bell', 'decor-lamp-retro-amber'],
  },
  {
    id: 'xbrain-founder',
    nameVi: 'XBrain Founder',
    descriptionVi: 'Một góc dành cho người mở đường.',
    theme: 'XBrain',
    availability: 'always',
    lifecycle: 'active',
    reward: 90,
    itemIds: ['decor-desk-globe', 'decor-photo-sunset', 'style-shirt-ochre'],
  },
  {
    id: 'xbrain-developer',
    nameVi: 'XBrain Developer',
    descriptionVi: 'Sách lập trình, cà phê và tai nghe.',
    theme: 'XBrain',
    availability: 'always',
    lifecycle: 'active',
    reward: 95,
    itemIds: ['decor-books-dev', 'gift-iced-milk-coffee', 'style-headset-pro'],
  },
  {
    id: 'xbrain-ai-lab',
    nameVi: 'XBrain AI Lab',
    descriptionVi: 'Góc khám phá và thử nghiệm của nhóm AI.',
    theme: 'XBrain',
    availability: 'always',
    lifecycle: 'active',
    reward: 100,
    itemIds: ['decor-robot-blue', 'style-glasses-titan', 'decor-books-design'],
  },
  {
    id: 'winter-office',
    nameVi: 'Mùa đông văn phòng',
    descriptionVi: 'Cây và hộp quà Giáng Sinh.',
    theme: 'Theo mùa',
    availability: 'seasonal-items',
    lifecycle: 'active',
    reward: 75,
    itemIds: ['seasonal-xmas-tree', 'seasonal-xmas-gift'],
  },
  {
    id: 'cozy-office',
    nameVi: 'Văn phòng ấm cúng',
    descriptionVi: 'Ánh đèn, khung ảnh và giai điệu nhẹ.',
    theme: 'Ấm cúng',
    availability: 'always',
    lifecycle: 'active',
    reward: 100,
    itemIds: ['decor-lamp-warm-led', 'decor-photo-interactive', 'decor-desk-radio'],
    optionalIds: ['decor-mug-terracotta'],
  },
  {
    id: 'smart-office',
    nameVi: 'Văn phòng thông minh',
    descriptionVi: 'Những thiết bị nhỏ hữu ích mỗi ngày.',
    theme: 'Thông minh',
    availability: 'always',
    lifecycle: 'active',
    reward: 95,
    itemIds: ['decor-digital-clock', 'decor-mini-fan'],
    optionalIds: ['decor-lamp-nordic-white'],
  },
  {
    id: 'aquarium-corner',
    nameVi: 'Góc thủy sinh',
    descriptionVi: 'Một góc sinh động với cá và cây.',
    theme: 'Thủy sinh',
    availability: 'always',
    lifecycle: 'active',
    reward: 110,
    itemIds: ['decor-aquarium', 'decor-living-plant'],
    optionalIds: ['decor-monstera-mini'],
  },
  {
    id: 'green-workspace',
    nameVi: 'Góc làm việc xanh',
    descriptionVi: 'Chăm cây và thêm sắc xanh lên bàn.',
    theme: 'Thiên nhiên',
    availability: 'always',
    lifecycle: 'active',
    reward: 90,
    itemIds: ['decor-living-plant', 'decor-bonsai-zen', 'decor-monstera-mini'],
    optionalIds: ['decor-cactus-mini'],
  },
  {
    id: 'retro-workspace',
    nameVi: 'Góc làm việc Retro',
    descriptionVi: 'Radio gỗ và ánh đèn cổ điển.',
    theme: 'Retro',
    availability: 'always',
    lifecycle: 'active',
    reward: 110,
    itemIds: ['decor-desk-radio', 'decor-lamp-retro-amber', 'decor-lamp-retro-sage'],
    optionalIds: ['decor-photo-sunset'],
  },
  {
    id: 'technology-collection',
    nameVi: 'Bộ sưu tập công nghệ',
    descriptionVi: 'Đồng hồ, âm thanh và robot để bàn.',
    theme: 'Công nghệ',
    availability: 'always',
    lifecycle: 'active',
    reward: 105,
    itemIds: ['decor-digital-clock', 'decor-mini-speaker', 'decor-robot-blue'],
    optionalIds: ['decor-mini-fan'],
  },
  {
    id: 'seasonal-office',
    nameVi: 'Góc tiệc sinh nhật',
    descriptionVi: 'Trang trí bàn trong dịp sinh nhật công ty.',
    theme: 'Theo mùa',
    seasonalEventId: 'birthday',
    availability: 'seasonal-items',
    lifecycle: 'active',
    reward: 100,
    itemIds: ['seasonal-bday-banner', 'seasonal-bday-lantern'],
    optionalIds: ['decor-photo-interactive'],
  },
  {
    id: 'xbrain-signature',
    nameVi: 'Dấu ấn XBrain',
    descriptionVi: 'Những món đặc trưng cho văn phòng XBrain.',
    theme: 'XBrain',
    availability: 'always',
    lifecycle: 'active',
    reward: 120,
    itemIds: ['decor-photo-interactive', 'decor-desk-globe', 'decor-robot-gold'],
    optionalIds: ['decor-desk-radio'],
  },
];

export function discoveredItems(history: readonly string[], inventory: readonly InventoryEntry[]): Set<string> {
  return new Set([...history, ...inventory.filter((entry) => entry.quantity > 0).map(({ itemId }) => itemId)]);
}

export function isCollectionAvailable(collection: CollectionDefinition, event: SeasonalEventId): boolean {
  return collection.lifecycle === 'active' && (!collection.seasonalEventId || collection.seasonalEventId === event);
}
