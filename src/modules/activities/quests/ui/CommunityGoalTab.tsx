import { useId } from 'react';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { useQuestsStore } from '../store/useQuestsStore';

export function CommunityGoalTab() {
  const communityGoal = useQuestsStore((s) => s.communityGoal);
  const claimCommunityGoal = useQuestsStore((s) => s.claimCommunityGoal);
  const progressLabel = useId();
  const communityPct = Math.min(
    100,
    Math.round((communityGoal.currentCount / Math.max(1, communityGoal.targetCount)) * 100),
  );

  return (
    <div className="space-y-4" data-testid="community-goal-panel">
      <div className="rounded-2xl border border-indigo-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
              Mục tiêu tuần {communityGoal.weekKey}
            </div>
            <h3 className="mt-0.5 text-base font-bold text-slate-900">{communityGoal.titleVi}</h3>
          </div>
          <div className="rounded-lg bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
            Thưởng chung: +{communityGoal.bonusOc} OC
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-800">
            <span id={progressLabel}>
              Tiến độ toàn văn phòng: {communityGoal.currentCount} / {communityGoal.targetCount} hoạt động
            </span>
            <span aria-hidden="true">{communityPct}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Tiến độ mục tiêu cộng đồng"
            aria-valuemin={0}
            aria-valuemax={communityGoal.targetCount}
            aria-valuenow={communityGoal.currentCount}
            aria-describedby={progressLabel}
            className="h-3.5 w-full overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className="h-full rounded-full bg-indigo-600 motion-safe:transition-[width]"
              style={{ width: `${communityPct}%` }}
            />
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-600">
          Mọi hoạt động chơi mini-game A06, trang trí bàn làm việc, tìm vật phẩm ẩn, hoàn thành nhiệm vụ và tặng quà cho
          đồng nghiệp đều đóng góp vào mục tiêu chung của văn phòng!
        </p>
        <p className="mt-2 text-xs text-slate-700">
          Khi văn phòng đạt mục tiêu, mỗi nhân viên đủ quyền có thể nhận thưởng một lần. Tuần mới bắt đầu lúc 00:00 thứ
          Hai theo giờ văn phòng.
        </p>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={communityGoal.claimedByPlayer || communityGoal.currentCount < communityGoal.targetCount}
            data-testid="claim-community-goal-btn"
            title={
              communityGoal.claimedByPlayer
                ? 'Bạn đã nhận thưởng mục tiêu cộng đồng tuần này'
                : communityGoal.currentCount < communityGoal.targetCount
                  ? `Cần thêm ${communityGoal.targetCount - communityGoal.currentCount} hoạt động để mở thưởng`
                  : `Nhận thưởng +${communityGoal.bonusOc} OC`
            }
            onClick={() => void claimCommunityGoal()}
            className={`min-h-[36px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${FOCUS_RING} ${
              communityGoal.claimedByPlayer
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                : communityGoal.currentCount >= communityGoal.targetCount
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            {communityGoal.claimedByPlayer
              ? 'Đã nhận thưởng tuần này'
              : communityGoal.currentCount >= communityGoal.targetCount
                ? `Nhận thưởng +${communityGoal.bonusOc} OC`
                : 'Đang tích lũy tiến độ...'}
          </button>
        </div>
      </div>
    </div>
  );
}
