import type { OfficeCommandHandlers } from '../../src/kernel/contracts/OfficeTransaction';
import {
  isCatalogPublishRequest,
  CATALOG_ID_PATTERN,
  MAX_CATALOG_DRAFTS,
  MAX_VERSIONED_CATALOG_CHANGES,
  type CatalogRevision,
} from '../../src/kernel/types/catalogManagement';
import { OFFICE_COLLECTIONS } from '../../src/modules/commerce/domain/collectionBook';
import { catalogTemplateCategories, getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';

export const publishCatalogItem: OfficeCommandHandlers<'PUBLISH_CATALOG_ITEM'>['PUBLISH_CATALOG_ITEM'] = (
  tx,
  command,
  now,
) => {
  const { profile, world } = tx;
  const fail = (errorVi: string) => ({ ok: false as const, profile, world, errorVi });
  const input = command.payload;
  if (!isCatalogPublishRequest(input)) return fail('Định nghĩa danh mục không hợp lệ.');
  const history = world.catalogRevisions ?? [];
  const previous = getItemDefinition(input.itemId, history);
  const base = getItemDefinition(input.templateId);
  if (
    !base ||
    (previous
      ? input.templateId !==
        (history
          .slice()
          .reverse()
          .find((entry) => entry.itemId === input.itemId)?.templateId ?? input.itemId)
      : input.retired) ||
    (input.shop && !base.capabilities.shop)
  ) {
    return fail('Mẫu vật phẩm hoặc khả năng bán không phù hợp.');
  }
  const category = input.category ?? previous?.category ?? base.category;
  if (
    !catalogTemplateCategories(base).includes(category) ||
    (input.allowGift && !base.capabilities.gift) ||
    (input.allowTrade && !base.capabilities.trade) ||
    (input.allowDrop && !base.capabilities.drop)
  )
    return fail('Danh mục hoặc quyền chuyển vật phẩm không phù hợp với mẫu.');
  if (
    (input.allowEnhance && !base.capabilities.enhance) ||
    (input.allowRecycle && !base.capabilities.recycle) ||
    input.collectionIds?.some(
      (id) => !OFFICE_COLLECTIONS.some((collection) => collection.id === id && collection.lifecycle === 'active'),
    )
  ) {
    return fail('Khả năng nâng cấp, tái chế hoặc bộ sưu tập không hợp lệ.');
  }
  if ((previous?.definitionVersion ?? 0) !== input.expectedVersion)
    return fail('Phiên bản đã thay đổi. Hãy tải lại danh mục.');
  if (history.length >= MAX_VERSIONED_CATALOG_CHANGES) return fail('Danh mục đã đạt giới hạn phiên bản.');
  const revision: CatalogRevision = {
    itemId: input.itemId,
    templateId: input.templateId,
    nameVi: input.nameVi.trim(),
    descriptionVi: input.descriptionVi.trim(),
    rank: input.rank,
    price: input.price,
    primary: input.primary,
    secondary: input.secondary,
    accent: input.accent,
    shop: input.shop,
    retired: input.retired,
    version: input.expectedVersion + 1,
    category,
    nameEn: input.nameEn?.trim(),
    descriptionEn: input.descriptionEn?.trim(),
    edition: input.edition?.trim(),
    allowGift: input.allowGift,
    allowTrade: input.allowTrade,
    allowDrop: input.allowDrop,
    ...(input.allowEnhance === undefined ? {} : { allowEnhance: input.allowEnhance }),
    ...(input.allowRecycle === undefined ? {} : { allowRecycle: input.allowRecycle }),
    ...(input.collectionIds === undefined ? {} : { collectionIds: [...input.collectionIds] }),
  };
  return {
    ok: true,
    profile: {
      ...profile,
      catalogDrafts: profile.catalogDrafts?.filter((draft) => draft.itemId !== input.itemId),
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    },
    world: {
      ...world,
      catalogRevisions: [...history, revision],
      auditLogs: [
        ...world.auditLogs,
        {
          id: JSON.stringify(['catalog', command.playerId, command.idempotencyKey]),
          timestamp: now,
          actorId: command.playerId,
          action: command.type,
          detail: JSON.stringify({ itemId: revision.itemId, version: revision.version, retired: revision.retired }),
        },
      ].slice(-250),
    },
  };
};

export const saveCatalogDraft: OfficeCommandHandlers<'SAVE_CATALOG_DRAFT'>['SAVE_CATALOG_DRAFT'] = (tx, command) => {
  const { profile, world } = tx;
  const request = command.payload;
  const fail = (errorVi: string) => ({ ok: false as const, profile, world, errorVi });
  if (
    !request ||
    typeof request.itemId !== 'string' ||
    !CATALOG_ID_PATTERN.test(request.itemId) ||
    (request.definition !== null &&
      (!isCatalogPublishRequest(request.definition) || request.itemId !== request.definition.itemId))
  ) {
    return fail('Bản nháp không hợp lệ.');
  }
  const remaining = (profile.catalogDrafts ?? []).filter((draft) => draft.itemId !== request.itemId);
  if (request.definition && remaining.length >= MAX_CATALOG_DRAFTS) return fail('Đã có quá nhiều bản nháp.');
  const draft = request.definition;
  const next = draft
    ? [
        {
          itemId: draft.itemId,
          templateId: draft.templateId,
          expectedVersion: draft.expectedVersion,
          nameVi: draft.nameVi,
          descriptionVi: draft.descriptionVi,
          rank: draft.rank,
          price: draft.price,
          primary: draft.primary,
          secondary: draft.secondary,
          accent: draft.accent,
          shop: draft.shop,
          retired: draft.retired,
          allowEnhance: draft.allowEnhance,
          allowRecycle: draft.allowRecycle,
          collectionIds: draft.collectionIds,
          category: draft.category,
          nameEn: draft.nameEn,
          descriptionEn: draft.descriptionEn,
          edition: draft.edition,
          allowGift: draft.allowGift,
          allowTrade: draft.allowTrade,
          allowDrop: draft.allowDrop,
        },
        ...remaining,
      ]
    : remaining;
  return {
    ok: true,
    world,
    profile: {
      ...profile,
      catalogDrafts: next,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    },
  };
};
