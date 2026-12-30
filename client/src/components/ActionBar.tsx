import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Clock, Lightbulb, RotateCcw } from 'lucide-react';
import {
  canBeat,
  evaluateHand,
  generateHints,
  type BidActionType,
  type Card,
  type EvaluatedHand,
  type RoomPhase,
} from '@doudizhu/shared';

interface ActionBarProps {
  phase: RoomPhase;
  isMyTurn: boolean;
  autoPlay: boolean;
  turnDeadlineMs: number | null;
  allowedBids: readonly BidActionType[];
  myHand: readonly Card[];
  selectedCards: readonly Card[];
  targetHand: EvaluatedHand | null;
  onSubmitBid: (action: BidActionType) => void;
  onPlaySelected: () => void;
  onPassTurn: () => void;
  onClearSelection: () => void;
  onSelectHintCards: (cards: readonly Card[]) => void;
  onCancelAutoPlay: () => void;
}

const BID_BUTTON_CONFIG: Record<
  BidActionType,
  { label: string; primary: boolean }
> = {
  CALL: { label: '叫地主', primary: true },
  NO_CALL: { label: '不叫', primary: false },
  GRAB: { label: '抢地主 ×2', primary: true },
  NO_GRAB: { label: '不抢', primary: false },
  SCORE_1: { label: '1 分', primary: true },
  SCORE_2: { label: '2 分', primary: true },
  SCORE_3: { label: '3 分', primary: true },
  PASS_SCORE: { label: '不叫', primary: false },
};

export const ActionBar: React.FC<ActionBarProps> = ({
  phase,
  isMyTurn,
  autoPlay,
  turnDeadlineMs,
  allowedBids,
  myHand,
  selectedCards,
  targetHand,
  onSubmitBid,
  onPlaySelected,
  onPassTurn,
  onClearSelection,
  onSelectHintCards,
  onCancelAutoPlay,
}) => {
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [hintCursor, setHintCursor] = useState<number>(0);

  useEffect(() => {
    setHintCursor(0);
  }, [isMyTurn, targetHand, myHand.length]);

  useEffect(() => {
    if (!turnDeadlineMs) {
      setRemainingSec(0);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((turnDeadlineMs - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [turnDeadlineMs]);

  const hints = useMemo(() => {
    if (phase !== 'PLAYING' || !isMyTurn) return [];
    return generateHints(myHand, targetHand);
  }, [phase, isMyTurn, myHand, targetHand]);

  const evaluatedSelection = useMemo(
    () => evaluateHand(selectedCards),
    [selectedCards]
  );

  const canPlaySelection =
    evaluatedSelection !== null && canBeat(evaluatedSelection, targetHand);

  const cannotBeatAny =
    phase === 'PLAYING' && isMyTurn && targetHand !== null && hints.length === 0;

  const handleCycleHint = () => {
    if (hints.length === 0) return;
    const idx = hintCursor % hints.length;
    onSelectHintCards(hints[idx]!);
    setHintCursor(idx + 1);
  };

  if (autoPlay && (phase === 'BIDDING' || phase === 'PLAYING')) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3 py-2">
        <div className="flex items-center gap-2 rounded-full border border-amber-400/40 bg-black/60 px-4 py-1.5 text-xs font-medium text-amber-200">
          <Bot className="h-4 w-4 text-amber-400" />
          当前处于自动托管出牌中
        </div>
        <button
          type="button"
          onClick={onCancelAutoPlay}
          className="rounded-full bg-amber-400 px-5 py-1.5 text-xs font-extrabold text-slate-950 shadow-lg transition hover:bg-amber-300"
        >
          取消托管
        </button>
      </div>
    );
  }

  if (!isMyTurn) {
    return <div className="h-11" />;
  }

  // 叫地主 / 抢地主 / 叫分阶段
  if (phase === 'BIDDING') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-2.5 py-1">
        <div className="flex items-center gap-1 rounded-full border border-amber-300/40 bg-black/50 px-3 py-1.5 text-xs font-bold text-amber-300">
          <Clock className="h-3.5 w-3.5" />
          {remainingSec}s
        </div>

        {allowedBids.map((bid) => {
          const cfg = BID_BUTTON_CONFIG[bid];
          return (
            <button
              key={bid}
              type="button"
              onClick={() => onSubmitBid(bid)}
              className={`rounded-full px-5 py-2 text-sm font-extrabold shadow-lg transition active:scale-95 ${
                cfg.primary
                  ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 hover:from-amber-200 hover:to-amber-400'
                  : 'border border-white/20 bg-slate-800/90 text-white hover:bg-slate-700'
              }`}
            >
              {cfg.label}
            </button>
          );
        })}
      </div>
    );
  }

  // 出牌阶段
  if (phase === 'PLAYING') {
    if (cannotBeatAny) {
      return (
        <div className="flex flex-col items-center gap-1.5 py-1">
          <span className="rounded-full bg-black/55 px-3 py-0.5 text-xs font-medium text-amber-200">
            没有能大过上家的牌
          </span>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-full border border-amber-300/40 bg-black/50 px-3 py-1.5 text-xs font-bold text-amber-300">
              <Clock className="h-3.5 w-3.5" />
              {remainingSec}s
            </div>
            <button
              type="button"
              onClick={onPassTurn}
              className="rounded-full bg-gradient-to-b from-amber-300 to-amber-500 px-7 py-2 text-sm font-extrabold text-slate-950 shadow-lg transition hover:from-amber-200 hover:to-amber-400 active:scale-95"
            >
              要不起
            </button>
          </div>
        </div>
      );
    }

    const invalidReason =
      selectedCards.length > 0 && !canPlaySelection
        ? !evaluatedSelection
          ? '所选牌型不合规则'
          : '所选牌压不过上家'
        : null;

    return (
      <div className="flex flex-col items-center gap-1 py-1">
        {invalidReason && (
          <span className="rounded-full bg-rose-950/85 px-3 py-0.5 text-[11px] font-medium text-rose-200 ring-1 ring-rose-400/40">
            {invalidReason}
          </span>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1 rounded-full border border-amber-300/40 bg-black/50 px-2.5 py-1.5 text-xs font-bold text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            {remainingSec}s
          </div>

          {targetHand !== null && (
            <button
              type="button"
              onClick={onPassTurn}
              className="rounded-full border border-white/20 bg-slate-800/90 px-4 py-2 text-xs font-bold text-white shadow transition hover:bg-slate-700 active:scale-95 sm:px-5 sm:text-sm"
            >
              不出
            </button>
          )}

          {selectedCards.length > 0 && (
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-3.5 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-black/65 sm:text-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重选
            </button>
          )}

          <button
            type="button"
            onClick={handleCycleHint}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-300/40 bg-emerald-700/90 px-4 py-2 text-xs font-bold text-white shadow transition hover:bg-emerald-600 active:scale-95 sm:px-5 sm:text-sm"
          >
            <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
            提示
          </button>

          <button
            type="button"
            disabled={!canPlaySelection}
            onClick={onPlaySelected}
            className="rounded-full bg-gradient-to-b from-amber-300 to-amber-500 px-6 py-2 text-xs font-extrabold text-slate-950 shadow-lg transition hover:from-amber-200 hover:to-amber-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-7 sm:text-sm"
          >
            {canPlaySelection && evaluatedSelection
              ? `出牌 · ${evaluatedSelection.label}`
              : '出牌'}
          </button>
        </div>
      </div>
    );
  }

  return null;
};
