import { getItemPreviewParts } from '../../../world/engine/enhancedVoxelAssets';
import type { CatalogItem } from '../../../kernel/types/inventory';

export function ItemVoxelBadge({ item, compact = false }: { item: CatalogItem; compact?: boolean }) {
  const body = getItemPreviewParts(item).body;
  const pieces = body
    .slice(0, 80)
    .map((part) => {
      const [x, y, z] = part.pos;
      const [width, height, depth] = part.scale;
      return {
        x: x - z * 0.36,
        y: -y + (x + z) * 0.25,
        width: width + depth * 0.2,
        height,
        far: x + z,
        color: part.color,
      };
    })
    .sort((a, b) => a.far - b.far);
  const left = Math.min(0, ...pieces.map((part) => part.x - part.width / 2));
  const top = Math.min(0, ...pieces.map((part) => part.y - part.height / 2));
  const right = Math.max(0.01, ...pieces.map((part) => part.x + part.width / 2));
  const bottom = Math.max(0.01, ...pieces.map((part) => part.y + part.height / 2));
  const fit = (0.76 * 36) / Math.max(right - left, bottom - top);
  const originX = 18 - ((left + right) / 2) * fit;
  const originY = 18 - ((top + bottom) / 2) * fit;
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-lg border border-slate-200/80 shadow-inner ${compact ? 'h-8 w-8' : 'h-12 w-12'}`}
      style={{ backgroundColor: `${item.palette.primary}18` }}
    >
      <svg viewBox="0 0 36 36" className={compact ? 'h-7 w-7' : 'h-10 w-10'} aria-hidden="true">
        {pieces.map((part, index) => (
          <rect
            key={index}
            fill={part.color}
            stroke="#111827"
            strokeOpacity={0.13}
            strokeWidth={0.25}
            x={originX + (part.x - part.width / 2) * fit}
            y={originY + (part.y - part.height / 2) * fit}
            width={Math.max(1, part.width * fit)}
            height={Math.max(1, part.height * fit)}
            rx={0.6}
          />
        ))}
      </svg>
    </div>
  );
}
