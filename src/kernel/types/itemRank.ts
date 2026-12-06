export const ITEM_RANKS = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'] as const;
export type ItemRank = (typeof ITEM_RANKS)[number];

interface ItemRankPresentation {
  readonly order: number;
  readonly nameEn: string;
  readonly nameVi: string;
  readonly color: `#${string}`;
  readonly icon: string;
  readonly borderStyle: 'solid' | 'double';
  readonly descriptionVi: string;
}

export const ITEM_RANK_METADATA = {
  D: {
    order: 0,
    nameEn: 'Common',
    nameVi: 'Phổ thông',
    color: '#9299A3',
    icon: '◇',
    borderStyle: 'solid',
    descriptionVi: 'Vật phẩm phổ biến, dễ sưu tầm.',
  },
  C: {
    order: 1,
    nameEn: 'Uncommon',
    nameVi: 'Không phổ biến',
    color: '#37A66A',
    icon: '◆',
    borderStyle: 'solid',
    descriptionVi: 'Vật phẩm ít gặp hơn.',
  },
  B: {
    order: 2,
    nameEn: 'Rare',
    nameVi: 'Hiếm',
    color: '#4389EC',
    icon: '✦',
    borderStyle: 'solid',
    descriptionVi: 'Vật phẩm hiếm trong bộ sưu tập.',
  },
  A: {
    order: 3,
    nameEn: 'Epic',
    nameVi: 'Sử thi',
    color: '#A366DC',
    icon: '✧',
    borderStyle: 'solid',
    descriptionVi: 'Vật phẩm nổi bật trong bộ sưu tập.',
  },
  S: {
    order: 4,
    nameEn: 'Legendary',
    nameVi: 'Huyền thoại',
    color: '#E8A132',
    icon: '★',
    borderStyle: 'solid',
    descriptionVi: 'Vật phẩm cấp huyền thoại.',
  },
  SS: {
    order: 5,
    nameEn: 'Mythic',
    nameVi: 'Thần thoại',
    color: '#E45C68',
    icon: '✶',
    borderStyle: 'double',
    descriptionVi: 'Vật phẩm cấp thần thoại.',
  },
  SSS: {
    order: 6,
    nameEn: 'Exalted',
    nameVi: 'Tối thượng',
    color: '#26B8BD',
    icon: '✷',
    borderStyle: 'double',
    descriptionVi: 'Vật phẩm ở hạng cao nhất.',
  },
} as const satisfies Record<ItemRank, ItemRankPresentation>;

export function compareItemRanks(a: ItemRank, b: ItemRank): number {
  return ITEM_RANK_METADATA[a].order - ITEM_RANK_METADATA[b].order;
}
