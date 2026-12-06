import type { DeskSlotId } from '../../kernel/types/customization';
import type {
  DefaultDeskPropPiece,
  DeskConflictContext,
  DeskVariantId,
  DeskVariantStyleMeta,
} from '../../kernel/types/deskPresentation';
import type { PetAccessoryStyle } from '../../kernel/types/inventory';
import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../kernel/types/voxel';

interface WorldItemAppearance {
  id: string;
  nameVi: string;
  baseModel: VoxelBaseModelId;
  palette: VoxelModelPalette;
  scale: number;
  behaviors?: readonly import('../../kernel/types/itemBehavior').ItemBehaviorDefinition[];
  petAccessoryStyle?: PetAccessoryStyle;
}

interface RenderBindings {
  getItemAppearance(itemId: string, version?: number): WorldItemAppearance | undefined;
  deskSurfaceY: number;
  deskSlotIds: readonly DeskSlotId[];
  deskVariantMeta: Record<DeskVariantId, DeskVariantStyleMeta>;
  getDeskVariantForId(deskId: string): DeskVariantId;
  getDeskMatSpecForVariant(variant: DeskVariantId, hasCenterSnapSlotItem: boolean): VoxelBoxSpecData[];
  resolveVisibleDefaultDeskProps(deskId: string, context: DeskConflictContext): readonly DefaultDeskPropPiece[];
  getDeskSlotWorldTransform(
    desk: { x: number; z: number; rotationY: number },
    slotId: DeskSlotId,
  ): { x: number; y: number; z: number; rotationY: number };
}

export let renderBindings: RenderBindings;

export function configureRenderBindings(bindings: RenderBindings): void {
  renderBindings = bindings;
}
