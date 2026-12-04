import { useCustomizationStore } from '../store/useCustomizationStore';
import { SavedPresets } from './SavedPresets';

export function AvatarLoadoutPanel({ itemName }: { itemName: (id: string) => string }) {
  const loadouts = useCustomizationStore((state) => state.avatarLoadouts);
  const update = useCustomizationStore((state) => state.manageAvatarLoadout);
  return <SavedPresets title="Bộ trang phục đã lưu" entries={loadouts} canSave canApply
    update={async (request) => (await update(request))?.ok ?? false}
    preview={(entry) => {
      const items = Object.values(entry.cosmetics).map(itemName);
      return <p className="pt-1">{items.length ? items.join(' · ') : 'Trang phục mặc định'}</p>;
    }} />;
}
