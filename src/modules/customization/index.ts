import { lazy } from 'react';

export { DESK_SURFACE_Y, DESK_SLOT_DEFINITIONS, DESK_SLOT_IDS, createEmptyDeskSlots, isClaimableA02Desk, getClaimableA02Desks, getDeskDisplayLabelVi, getDeskSlotWorldTransform, isItemDeskPlaceable, claimDeskInWorld, releaseDeskInWorld, updateDeskSlotsInWorld } from './domain/deskSystem';
export { ALL_DESK_VARIANTS, DESK_VARIANT_META, getDeskVariantForId, buildDeskVariantMap, resolveVisibleDefaultDeskProps, getDeskMatSpecForVariant } from './domain/deskVariants';
export { customizationCommands } from './services/commands';
export { connectCustomizationClient, useCustomizationStore } from './store/useCustomizationStore';

export const LazyDeskEditorModal = lazy(() => import('./ui/DeskEditorModal'));
