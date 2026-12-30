import React, { useState } from 'react';
import { Crown, Eye, EyeOff, LogOut, Play, Trophy } from 'lucide-react';
import type {
  SeatIndex,
  SeatPublicView,
  SettlementSummary,
} from '@doudizhu/shared';

interface SettlementModalProps {
  mySeat: SeatIndex;
  isHost: boolean;
  seats: readonly [SeatPublicView, SeatPublicView, SeatPublicView];
  settlement: SettlementSummary;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
}

export const SettlementModal: React.FC<SettlementModalProps> = ({
  mySeat,
  isHost,
  seats,
  settlement,
  onPlayAgain,
  onLeaveRoom,
}) => {
  const [peekTable, setPeekTable] = useState(false);

  const myRole = mySeat === settlement.landlordSeat ? 'LANDLORD' : 'FARMER';
  const iWon = myRole === settlement.winnerRole;
  const { breakdown } = settlement;

  if (peekTable) {
    return (
      <div className="fixed bottom-4 right-4 z-50">
        <button
          type="button"
          onClick={() => setPeekTable(false)}
          className="flex items-center gap-2 rounded-full bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-2xl hover:bg-amber-300"
        >
          <EyeOff className="h-4 w-4" />
          返回结算榜单
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-amber-400/40 bg-gradient-to-b from-[#134e2c] to-[#072614] p-6 shadow-2xl">
        {/* 胜负主标题 */}
        <div className="text-center">
          <div
            className={`mx-auto mb-2 inline-flex items-center gap-2 rounded-full px-4 py-1 text-xs font-bold ${
              iWon
                ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                : 'bg-slate-500/25 text-slate-200 ring-1 ring-white/20'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            {settlement.winnerRole === 'LANDLORD' ? '地主阵营获胜' : '农民阵营合作获胜'}
          </div>
          <h2
            className={`text-3xl font-black tracking-wider ${
              iWon ? 'text-amber-300' : 'text-slate-200'
            }`}
          >
            {iWon ? '本局胜利！' : '本局惜败'}
          </h2>
        </div>

        {/* 倍率明细条 */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-emerald-100">
          <span>底分 {breakdown.baseScore}</span>
          <span>×</span>
          <span>抢地主 ×{breakdown.grabMultiplier}</span>
          {breakdown.bombCount > 0 && (
            <>
              <span>×</span>
              <span className="font-bold text-amber-300">
                炸弹({breakdown.bombCount}) ×{2 ** breakdown.bombCount}
              </span>
            </>
          )}
          {breakdown.isSpring && (
            <>
              <span>×</span>
              <span className="rounded bg-red-600/80 px-1.5 py-0.5 font-bold text-white">
                春天 ×2
              </span>
            </>
          )}
          {breakdown.isAntiSpring && (
            <>
              <span>×</span>
              <span className="rounded bg-emerald-600/80 px-1.5 py-0.5 font-bold text-white">
                反春 ×2
              </span>
            </>
          )}
          <span>=</span>
          <span className="font-extrabold text-amber-300">
            总倍数 ×{breakdown.totalMultiplier}
          </span>
        </div>

        {/* 三家得分排行表 */}
        <div className="mt-4 space-y-2">
          {seats.map((s) => {
            const delta = settlement.seatDeltas[s.seat];
            const total = settlement.seatTotals[s.seat];
            const isMe = s.seat === mySeat;
            const isLandlord = s.seat === settlement.landlordSeat;

            return (
              <div
                key={s.seat}
                className={`flex items-center justify-between rounded-xl border px-4 py-2.5 ${
                  isMe
                    ? 'border-amber-400/50 bg-amber-400/15'
                    : 'border-white/10 bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-bold ${
                      isLandlord
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-emerald-700 text-emerald-100'
                    }`}
                  >
                    {isLandlord && <Crown className="h-3 w-3" />}
                    {isLandlord ? '地主' : '农民'}
                  </span>
                  <span className="text-sm font-bold text-white">
                    {s.nickname}
                    {isMe ? ' (我)' : ''}
                  </span>
                </div>

                <div className="flex items-center gap-4 text-right">
                  <div>
                    <div className="text-[11px] text-emerald-200/70">本局</div>
                    <div
                      className={`font-mono text-sm font-extrabold ${
                        delta >= 0 ? 'text-amber-300' : 'text-rose-300'
                      }`}
                    >
                      {delta >= 0 ? `+${delta}` : delta}
                    </div>
                  </div>
                  <div className="min-w-[52px]">
                    <div className="text-[11px] text-emerald-200/70">总积分</div>
                    <div className="font-mono text-sm font-bold text-white">
                      {total}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 操作按钮组 */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setPeekTable(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-emerald-100 hover:bg-white/10"
          >
            <Eye className="h-4 w-4" />
            查看桌面明牌
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4" />
              离开房间
            </button>

            <button
              type="button"
              onClick={onPlayAgain}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg hover:from-amber-300 hover:to-amber-400"
            >
              <Play className="h-4 w-4" />
              {isHost ? '再来一局' : seats[mySeat].ready ? '已准备，等房主开局' : '准备下一局'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
