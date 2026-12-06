import type { SeasonalEventId } from '../../../kernel/types/activity';

export interface CraftingRecipe {
  id: string;
  nameVi: string;
  outputId: string;
  inputs: readonly { itemId: string; quantity: number }[];
  inputInstanceId?: string;
  coinCost: number;
  blueprintCollectionId?: string;
  event?: SeasonalEventId;
  revision: number;
  status: 'active' | 'retired';
}

export const CRAFTING_RECIPES: readonly CraftingRecipe[] = [
  {
    id: 'tea-break-desk-set',
    nameVi: 'Góc trà chiều',
    outputId: 'decor-mug-matcha',
    revision: 1,
    status: 'active',
    coinCost: 0,
    inputs: [
      { itemId: 'gift-matcha-latte', quantity: 2 },
      { itemId: 'gift-mini-cake', quantity: 1 },
    ],
  },
  {
    id: 'coffee-desk-set',
    nameVi: 'Góc cà phê',
    outputId: 'decor-mug-terracotta',
    revision: 1,
    status: 'active',
    coinCost: 0,
    inputs: [
      { itemId: 'gift-iced-milk-coffee', quantity: 2 },
      { itemId: 'gift-mini-cake', quantity: 1 },
    ],
  },
  {
    id: 'maple-bonsai-blueprint',
    nameVi: 'Bonsai phong',
    outputId: 'decor-bonsai-maple',
    inputs: [{ itemId: 'material-polishing-kit', quantity: 2 }],
    inputInstanceId: 'decor-bonsai-zen',
    coinCost: 30,
    blueprintCollectionId: 'desk-garden',
    revision: 1,
    status: 'active',
  },
  {
    id: 'gold-robot-blueprint',
    nameVi: 'Robot ánh vàng',
    outputId: 'decor-robot-gold',
    inputs: [{ itemId: 'material-polishing-kit', quantity: 3 }],
    inputInstanceId: 'decor-robot-blue',
    coinCost: 45,
    blueprintCollectionId: 'cyber-office',
    revision: 1,
    status: 'active',
  },
];

export function craftingRecipe(id: string) {
  return CRAFTING_RECIPES.find((recipe) => recipe.id === id);
}
