import { ITEM_RANK_METADATA, type ItemRank } from '../../kernel/types/itemRank';

export function ItemRankBadge({ rank }: { rank: ItemRank }) {
  const metadata = ITEM_RANK_METADATA[rank];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded border-2 bg-white px-1.5 text-[11px] font-bold text-slate-800"
      style={{ borderColor: metadata.color, borderStyle: metadata.borderStyle }}
      title={`${metadata.nameVi}: ${metadata.descriptionVi}`}
    >
      <span aria-hidden="true">{metadata.icon}</span>
      <span className="sr-only">Hạng </span>
      {rank}
    </span>
  );
}
