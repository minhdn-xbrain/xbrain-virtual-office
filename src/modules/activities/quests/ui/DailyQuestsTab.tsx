import { CheckCircle2 } from 'lucide-react';
import type { HiddenObjectSpawn } from '../../../../kernel/types/activity';
import type { ZoneId } from '../../../../kernel/types/zone';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { DAILY_QUEST_DEFINITIONS } from '../domain/dailyQuests';
import { useQuestsStore } from '../store/useQuestsStore';

export function DailyQuestsTab({
  todayHidden,
  collectedSet,
  visitZone,
}: {
  todayHidden: HiddenObjectSpawn[];
  collectedSet: ReadonlySet<string>;
  visitZone: (zone: ZoneId) => void;
}) {
  const questsDateKey = useQuestsStore((s) => s.questsDateKey);
  const quests = useQuestsStore((s) => s.quests);
  const claimQuest = useQuestsStore((s) => s.claimQuest);

  return (
    <div className="space-y-5" data-testid="daily-quests-panel">
      {/* 5 Daily Quests */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
          5 Nhiệm vụ ngày hôm nay ({questsDateKey})
        </h3>
        {DAILY_QUEST_DEFINITIONS.map((q) => {
          const prog = quests[q.id] ?? {
            questId: q.id,
            progress: 0,
            claimed: false,
          };
          const pct = Math.min(100, Math.round((prog.progress / q.target) * 100));
          const ready = !prog.claimed && prog.progress >= q.target;

          return (
            <div
              key={q.id}
              data-testid={`quest-row-${q.id}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{q.titleVi}</span>
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-900">
                    +{q.rewardOc} OC
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">{q.descriptionVi}</p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-2 w-40 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all ${
                        prog.claimed ? 'bg-emerald-600' : 'bg-blue-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-700">
                    {prog.progress}/{q.target}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={!ready}
                data-testid={`claim-quest-${q.id}`}
                title={
                  prog.claimed
                    ? 'Bạn đã nhận thưởng nhiệm vụ này hôm nay'
                    : ready
                      ? `Nhận thưởng +${q.rewardOc} OC`
                      : `Hoàn thành tiến độ (${prog.progress}/${q.target}) để nhận thưởng`
                }
                onClick={() => void claimQuest(q.id)}
                className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  prog.claimed
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : ready
                      ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                {prog.claimed ? 'Đã nhận' : ready ? 'Nhận thưởng' : 'Chưa xong'}
              </button>
            </div>
          );
        })}
      </div>

      {/* 5 Daily Hidden Objects Radar */}
      <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-teal-900">
              Vật phẩm ẩn trong ngày ({collectedSet.size}/{todayHidden.length})
            </h3>
            <p className="text-[11px] text-teal-800">
              Đi đến khu vực gợi ý và nhấn phím E để thu thập (+25 OC mỗi vật phẩm)
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {todayHidden.map((obj) => {
            const found = collectedSet.has(obj.id);
            return (
              <div
                key={obj.id}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                  found
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-teal-200 bg-white text-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-bold">{obj.nameVi}</div>
                  <div className="text-[11px] text-slate-600">Khu vực {obj.zoneId}</div>
                </div>
                {found ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-label="Đã thu thập" />
                ) : (
                  <button
                    type="button"
                    onClick={() => visitZone(obj.zoneId)}
                    className={`min-h-[30px] rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-teal-800 ${FOCUS_RING}`}
                  >
                    Tới {obj.zoneId}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
