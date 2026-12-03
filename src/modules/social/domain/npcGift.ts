import type { CatalogItem } from '../../../kernel/types/inventory';

export function getNpcGiftThankYouLine(npcName: string, itemId: string, item: CatalogItem | undefined): string {
  const itemLabel = item ? item.nameVi : 'món quà dễ thương';
  const templates = [
    `Cảm ơn bạn nhiều lắm vì ${itemLabel}! Vui quá đi!`,
    `Ôi ${itemLabel}! Bạn thật chu đáo, cảm ơn nhiều nhé!`,
    `${npcName} nhận được ${itemLabel} rồi, cảm ơn đồng nghiệp tuyệt vời!`,
  ];
  let sum = 0;
  for (let i = 0; i < itemId.length; i += 1) sum += itemId.charCodeAt(i);
  return templates[sum % templates.length];
}
