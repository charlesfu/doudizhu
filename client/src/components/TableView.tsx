import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Crown,
  Lock,
  LogOut,
  Play,
  Share2,
  Trash2,
  Unlock,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import type {
  BidActionType,
  PersonalizedRoomState,
  SeatIndex,
  SeatPublicView,
  SeatTableAction,
} from '@doudizhu/shared';
import { useSlideSelect } from '../hooks/useSlideSelect';
import { PlayingCard } from './PlayingCard';
import { HandArea } from './HandArea';
import { ActionBar } from './ActionBar';
import { InviteModal } from './InviteModal';
import { SettlementModal } from './SettlementModal';

interface TableViewProps {
  state: PersonalizedRoomState;
  errorMessage: string | null;
  onLeaveRoom: () => void;
  onSetReady: (ready: boolean) => void;
  onAddBot: (seat?: SeatIndex) => void;
  onRemoveBot: (seat: SeatIndex) => void;
  onKickPlayer: (seat: SeatIndex) => void;
  onStartGame: () => void;
  onSubmitBid: (action: BidActionType) => void;
  onPlayCards: (cardIds: string[]) => void;
  onPassTurn: () => void;
  onSetAutoPlay: (autoPlay: boolean) => void;
}

const SeatActionDisplay: React.FC<{
  action: SeatTableAction;
  align?: 'left' | 'right' | 'center';
}> = ({ action, align = 'center' }) => {
  if (!action) return null;

  const alignClass =
    align === 'left'
      ? 'items-start'
      : align === 'right'
        ? 'items-end'
        : 'items-center';

  if (action.kind === 'BID' || action.kind === 'PASS') {
    const isPositiveBid =
      action.kind === 'BID' &&
      action.action !== 'NO_CALL' &&
      action.action !== 'NO_GRAB' &&
      action.action !== 'PASS_SCORE';

    return (
      <div className={`flex flex-col ${alignClass}`}>
        <span
          className={`rounded-full px-3.5 py-1 text-xs font-extrabold shadow-md sm:text-sm ${
            isPositiveBid
              ? 'bg-amber-400 text-slate-950'
              : 'border border-white/15 bg-black/55 text-emerald-100'
          }`}
        >
          {action.label}
        </span>
      </div>
    );
  }

  // action.kind === 'PLAY'
  const { hand } = action;
  const isBigBomb = hand.type === 'BOMB' || hand.type === 'ROCKET';

  return (
    <div className={`flex flex-col gap-1 ${alignClass}`}>
      {(hand.cardCount >= 4 || isBigBomb) && (
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold shadow ${
            isBigBomb
              ? 'bg-gradient-to-r from-red-600 to-amber-500 text-white'
              : 'bg-black/50 text-amber-200'
          }`}
        >
          {hand.label}
        </span>
      )}
      <div className="flex flex-wrap items-center justify-center">
        {hand.cards.map((card, i) => (
          <div
            key={card.id}
            style={{ marginLeft: i === 0 ? 0 : '-18px', zIndex: i + 1 }}
          >
            <PlayingCard card={card} size="sm" />
          </div>
        ))}
      </div>
    </div>
  );
};

const OpponentSeatCard: React.FC<{
  seatView: SeatPublicView;
  side: 'left' | 'right';
  phase: PersonalizedRoomState['phase'];
  isCurrentTurn: boolean;
  turnRemainingSec: number;
  amHost: boolean;
  onAddBot: (seat: SeatIndex) => void;
  onRemoveBot: (seat: SeatIndex) => void;
  onKickPlayer: (seat: SeatIndex) => void;
  onOpenInvite: () => void;
}> = ({
  seatView,
  side,
  phase,
  isCurrentTurn,
  turnRemainingSec,
  amHost,
  onAddBot,
  onRemoveBot,
  onKickPlayer,
  onOpenInvite,
}) => {
  if (!seatView.occupied) {
    return (
      <div className="flex w-36 flex-col items-center rounded-2xl border border-dashed border-white/20 bg-black/25 p-3 text-center sm:w-44">
        <span className="text-xs font-medium text-emerald-200/70">
          {side === 'left' ? '上家空位' : '下家空位'}
        </span>
        {amHost && phase === 'WAITING' ? (
          <div className="mt-2 flex w-full flex-col gap-1.5">
            <button
              type="button"
              onClick={() => onAddBot(seatView.seat)}
              className="flex items-center justify-center gap-1 rounded-lg bg-emerald-600/90 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500"
            >
              <Bot className="h-3.5 w-3.5" />+ 添加 AI
            </button>
            <button
              type="button"
              onClick={onOpenInvite}
              className="flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-white/10"
            >
              <UserPlus className="h-3 w-3" />
              邀请好友
            </button>
          </div>
        ) : (
          <span className="mt-1.5 text-[11px] text-emerald-200/50">
            等待玩家入座...
          </span>
        )}
      </div>
    );
  }

  const lowCardAlert =
    phase === 'PLAYING' && seatView.cardCount > 0 && seatView.cardCount <= 2;

  return (
    <div
      className={`flex flex-col gap-2 ${
        side === 'left' ? 'items-start' : 'items-end'
      }`}
    >
      <div
        className={`relative w-36 rounded-2xl border p-2.5 backdrop-blur-sm transition sm:w-44 sm:p-3 ${
          isCurrentTurn
            ? 'border-amber-400 bg-black/55 ring-2 ring-amber-400/40'
            : 'border-white/15 bg-black/35'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {seatView.role === 'LANDLORD' && (
              <span className="shrink-0 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                地主
              </span>
            )}
            {seatView.role === 'FARMER' && (
              <span className="shrink-0 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-emerald-100">
                农民
              </span>
            )}
            <span className="truncate text-xs font-bold text-white sm:text-sm">
              {seatView.nickname}
            </span>
          </div>

          {seatView.isHost && (
            <span title="房主" className="shrink-0">
              <Crown className="h-3.5 w-3.5 text-amber-400" />
            </span>
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-emerald-200/80">
          <span>积分: {seatView.roomScore}</span>
          {!seatView.online ? (
            <span className="rounded bg-rose-600/80 px-1.5 text-[10px] text-white">
              离线托管
            </span>
          ) : seatView.autoPlay ? (
            <span className="rounded bg-amber-500/30 px-1.5 text-[10px] text-amber-200">
              托管中
            </span>
          ) : phase === 'WAITING' ? (
            <span
              className={
                seatView.ready ? 'font-bold text-emerald-300' : 'text-amber-300'
              }
            >
              {seatView.ready ? '已准备' : '未准备'}
            </span>
          ) : null}
        </div>

        {/* 剩余张数与警报灯 */}
        {(phase === 'BIDDING' || phase === 'PLAYING') && (
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <div className="card-back-pattern flex h-7 w-5 items-center justify-center rounded border border-amber-300/60 font-mono text-xs font-extrabold text-amber-200">
                {seatView.cardCount}
              </div>
              <span className="text-[11px] text-emerald-100/80">张手牌</span>
            </div>

            {isCurrentTurn && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                <Clock className="h-3 w-3" />
                {turnRemainingSec}s
              </span>
            )}
          </div>
        )}

        {lowCardAlert && (
          <div className="mt-1.5 flex animate-pulse items-center gap-1 rounded-lg bg-red-600/90 px-2 py-0.5 text-[11px] font-extrabold text-white">
            <AlertTriangle className="h-3 w-3" />
            警报：仅剩 {seatView.cardCount} 张！
          </div>
        )}

        {/* 等待阶段房主管理按钮 */}
        {amHost && phase === 'WAITING' && (
          <div className="mt-2 border-t border-white/10 pt-2">
            {seatView.isBot ? (
              <button
                type="button"
                onClick={() => onRemoveBot(seatView.seat)}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3 w-3" />
                移除 AI
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onKickPlayer(seatView.seat)}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/20"
              >
                <UserMinus className="h-3 w-3" />
                移出房间
              </button>
            )}
          </div>
        )}
      </div>

      {/* 局末明牌展示 */}
      {phase === 'FINISHED' &&
        seatView.revealedHand &&
        seatView.revealedHand.length > 0 && (
          <div
            className={`flex max-w-[210px] flex-wrap ${
              side === 'left' ? 'justify-start' : 'justify-end'
            }`}
          >
            {seatView.revealedHand.map((c, idx) => (
              <div
                key={c.id}
                style={{ marginLeft: idx === 0 ? 0 : '-14px', zIndex: idx + 1 }}
              >
                <PlayingCard card={c} size="xs" />
              </div>
            ))}
          </div>
        )}
    </div>
  );
};

export const TableView: React.FC<TableViewProps> = ({
  state,
  errorMessage,
  onLeaveRoom,
  onSetReady,
  onAddBot,
  onRemoveBot,
  onKickPlayer,
  onStartGame,
  onSubmitBid,
  onPlayCards,
  onPassTurn,
  onSetAutoPlay,
}) => {
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [turnRemainingSec, setTurnRemainingSec] = useState(0);

  const {
    selectedIds,
    selectedCards,
    dragIndexSet,
    handleCardPointerDown,
    handleContainerPointerMove,
    clearSelection,
    selectSpecificCards,
  } = useSlideSelect(state.myHand);

  useEffect(() => {
    if (!state.turnDeadlineMs) {
      setTurnRemainingSec(0);
      return;
    }
    const tick = () => {
      setTurnRemainingSec(
        Math.max(0, Math.ceil((state.turnDeadlineMs! - Date.now()) / 1000))
      );
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [state.turnDeadlineMs]);

  const mySeat = state.mySeat;
  const rightSeatIdx = ((mySeat + 1) % 3) as SeatIndex; // 下家在右
  const leftSeatIdx = ((mySeat + 2) % 3) as SeatIndex; // 上家在左

  const myView = state.seats[mySeat];
  const rightView = state.seats[rightSeatIdx];
  const leftView = state.seats[leftSeatIdx];

  const amHost = myView.isHost;
  const isMyTurn = state.currentTurn === mySeat;

  const targetHand =
    state.lastValidPlay && state.lastValidPlay.seat !== mySeat
      ? state.lastValidPlay.hand
      : null;

  const handlePlaySelected = () => {
    if (selectedCards.length === 0) return;
    onPlayCards(selectedCards.map((c) => c.id));
    clearSelection();
  };

  const occupiedCount = state.seats.filter((s) => s.occupied).length;
  const allReady =
    occupiedCount === 3 && state.seats.every((s) => s.occupied && s.ready);

  const handleQuickFillBotsAndStart = () => {
    const emptySeats = state.seats.filter((s) => !s.occupied);
    for (const empty of emptySeats) {
      onAddBot(empty.seat);
    }
    setTimeout(() => {
      onStartGame();
    }, 80);
  };

  return (
    <div className="felt-table-bg felt-rim-border safe-bottom flex min-h-screen w-full flex-col justify-between overflow-hidden">
      {/* 顶部信息栏：房间号 + 底牌区 + 倍率 + 邀请/托管/退出 */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/40 px-3 py-2 backdrop-blur-md sm:px-6 sm:py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-black/40 px-2.5 py-1">
            {state.hasPassword ? (
              <span title="加密私密房" className="inline-flex">
                <Lock className="h-3.5 w-3.5 text-amber-400" />
              </span>
            ) : (
              <span title="公开房间" className="inline-flex">
                <Unlock className="h-3.5 w-3.5 text-emerald-400" />
              </span>
            )}
            <span className="text-xs text-emerald-200/80">房号</span>
            <span className="font-mono text-sm font-extrabold tracking-wider text-amber-300">
              {state.roomId}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowInviteModal(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-200 transition hover:bg-amber-400/25"
          >
            <Share2 className="h-3.5 w-3.5" />
            邀请
          </button>
        </div>

        {/* 中央三张底牌与实时倍率 */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/35 px-2.5 py-1">
            <span className="mr-1 hidden text-xs text-emerald-200/75 sm:inline">
              底牌
            </span>
            {state.holeCards ? (
              state.holeCards.map((c) => (
                <PlayingCard key={c.id} card={c} size="xs" />
              ))
            ) : (
              <>
                <PlayingCard faceDown size="xs" />
                <PlayingCard faceDown size="xs" />
                <PlayingCard faceDown size="xs" />
              </>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-amber-400/25 bg-black/40 px-3 py-1.5 text-xs">
            <span className="text-emerald-200/80">
              底分 <strong className="text-white">{state.multiplier.baseScore}</strong>
            </span>
            <span className="text-white/25">|</span>
            <span className="text-emerald-200/80">
              倍数{' '}
              <strong className="font-mono text-sm text-amber-300">
                ×{state.multiplier.totalMultiplier}
              </strong>
            </span>
          </div>
        </div>

        {/* 右侧控制按钮 */}
        <div className="flex items-center gap-2">
          {(state.phase === 'BIDDING' || state.phase === 'PLAYING') && (
            <button
              type="button"
              onClick={() => onSetAutoPlay(!myView.autoPlay)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                myView.autoPlay
                  ? 'border-amber-400 bg-amber-400 text-slate-950'
                  : 'border-white/15 bg-white/5 text-emerald-100 hover:bg-white/10'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              {myView.autoPlay ? '托管中' : '托管'}
            </button>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            退出
          </button>
        </div>
      </header>

      {errorMessage && (
        <div className="mx-auto mt-2 max-w-md rounded-xl border border-rose-400/50 bg-rose-950/90 px-4 py-2 text-center text-xs font-semibold text-rose-100 shadow-lg">
          {errorMessage}
        </div>
      )}

      {/* 牌桌中部区域：左（上家） + 中央出牌/等待面板 + 右（下家） */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-3 py-3 sm:px-6">
        <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-12 sm:items-center">
          {/* 左：上家信息 */}
          <div className="col-span-1 flex flex-col items-start gap-2 sm:col-span-3">
            <OpponentSeatCard
              seatView={leftView}
              side="left"
              phase={state.phase}
              isCurrentTurn={state.currentTurn === leftSeatIdx}
              turnRemainingSec={turnRemainingSec}
              amHost={amHost}
              onAddBot={onAddBot}
              onRemoveBot={onRemoveBot}
              onKickPlayer={onKickPlayer}
              onOpenInvite={() => setShowInviteModal(true)}
            />
            <div className="min-h-[54px] pl-1">
              <SeatActionDisplay action={leftView.lastAction} align="left" />
            </div>
          </div>

          {/* 右（移动端并排在右上，桌面端在右侧第10-12列）：下家信息 */}
          <div className="col-span-1 flex flex-col items-end gap-2 sm:order-3 sm:col-span-3">
            <OpponentSeatCard
              seatView={rightView}
              side="right"
              phase={state.phase}
              isCurrentTurn={state.currentTurn === rightSeatIdx}
              turnRemainingSec={turnRemainingSec}
              amHost={amHost}
              onAddBot={onAddBot}
              onRemoveBot={onRemoveBot}
              onKickPlayer={onKickPlayer}
              onOpenInvite={() => setShowInviteModal(true)}
            />
            <div className="min-h-[54px] pr-1">
              <SeatActionDisplay action={rightView.lastAction} align="right" />
            </div>
          </div>

          {/* 中央舞台区（等待准备面板 / 对局桌面提示） */}
          <div className="col-span-2 flex flex-col items-center justify-center py-2 sm:order-2 sm:col-span-6">
            {state.phase === 'WAITING' ? (
              <div className="w-full max-w-sm rounded-2xl border border-amber-400/30 bg-black/40 p-5 text-center shadow-xl backdrop-blur-sm">
                <div className="text-xs font-medium text-emerald-200/80">
                  {state.bidMode === 'grab' ? '欢乐抢地主模式' : '经典叫分模式'} ·{' '}
                  {state.hasPassword ? '私密加密房' : '公开房间'}
                </div>
                <div className="mt-1 text-lg font-extrabold text-amber-100">
                  {state.roomName}
                </div>
                <div className="mt-1 font-mono text-sm text-amber-300">
                  房间号：{state.roomId}（已入座 {occupiedCount}/3）
                </div>

                <div className="mt-4 flex flex-col gap-2.5">
                  {amHost ? (
                    <>
                      <button
                        type="button"
                        disabled={!allReady}
                        onClick={onStartGame}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg transition hover:from-amber-300 hover:to-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Play className="h-4 w-4" />
                        {allReady
                          ? '全员就绪 · 开始发牌'
                          : occupiedCount < 3
                            ? `等待入座 (${occupiedCount}/3)`
                            : '等待玩家点击准备'}
                      </button>

                      {occupiedCount < 3 && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setShowInviteModal(true)}
                            className="flex items-center justify-center gap-1 rounded-xl border border-amber-400/35 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/25"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            邀请好友
                          </button>
                          <button
                            type="button"
                            onClick={handleQuickFillBotsAndStart}
                            className="flex items-center justify-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-600/35 px-3 py-2 text-xs font-bold text-emerald-100 hover:bg-emerald-600/55"
                          >
                            <Bot className="h-3.5 w-3.5" />
                            AI 补位开局
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSetReady(!myView.ready)}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold shadow-lg transition ${
                        myView.ready
                          ? 'border border-emerald-400/50 bg-emerald-800/70 text-emerald-100 hover:bg-emerald-700'
                          : 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:from-amber-300 hover:to-amber-400'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {myView.ready ? '已准备（点击取消）' : '点击准备'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[84px] flex-col items-center justify-center">
                {/* 本家刚打出的牌显示在牌桌中央偏下 */}
                <SeatActionDisplay action={myView.lastAction} align="center" />
              </div>
            )}
          </div>
        </div>
      </main>

      {/* 底部本家区域：操作按钮栏 + 手牌滑选区 + 本家状态栏 */}
      <footer className="w-full px-2 pb-2 sm:px-6">
        <ActionBar
          phase={state.phase}
          isMyTurn={isMyTurn}
          autoPlay={myView.autoPlay}
          turnDeadlineMs={state.turnDeadlineMs}
          allowedBids={state.allowedBids}
          myHand={state.myHand}
          selectedCards={selectedCards}
          targetHand={targetHand}
          onSubmitBid={onSubmitBid}
          onPlaySelected={handlePlaySelected}
          onPassTurn={() => {
            clearSelection();
            onPassTurn();
          }}
          onClearSelection={clearSelection}
          onSelectHintCards={selectSpecificCards}
          onCancelAutoPlay={() => onSetAutoPlay(false)}
        />

        {state.phase !== 'WAITING' && (
          <HandArea
            cards={state.myHand}
            isLandlord={myView.role === 'LANDLORD'}
            selectedIds={selectedIds}
            dragIndexSet={dragIndexSet}
            onCardPointerDown={handleCardPointerDown}
            onContainerPointerMove={handleContainerPointerMove}
          />
        )}

        {/* 本家底部身份名片条 */}
        <div className="mx-auto mt-2 flex max-w-2xl items-center justify-between rounded-2xl border border-white/15 bg-black/45 px-4 py-2 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            {myView.role === 'LANDLORD' && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-0.5 text-xs font-black text-slate-950">
                <Crown className="h-3.5 w-3.5" />
                地主
              </span>
            )}
            {myView.role === 'FARMER' && (
              <span className="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-emerald-100">
                农民
              </span>
            )}
            <span className="text-sm font-bold text-amber-100">
              {myView.nickname}
            </span>
            {amHost && (
              <span className="rounded border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                房主
              </span>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs text-emerald-200/85">
            <span>
              手牌：<strong className="text-white">{state.myHand.length}</strong>
            </span>
            <span>
              累计积分：
              <strong
                className={`font-mono ${
                  myView.roomScore >= 0 ? 'text-amber-300' : 'text-rose-300'
                }`}
              >
                {myView.roomScore >= 0
                  ? `+${myView.roomScore}`
                  : myView.roomScore}
              </strong>
            </span>
          </div>
        </div>
      </footer>

      {showInviteModal && (
        <InviteModal
          roomId={state.roomId}
          roomName={state.roomName}
          hasPassword={state.hasPassword}
          onClose={() => setShowInviteModal(false)}
        />
      )}

      {state.phase === 'FINISHED' && state.settlement && (
        <SettlementModal
          mySeat={mySeat}
          isHost={amHost}
          seats={state.seats}
          settlement={state.settlement}
          onPlayAgain={() => {
            if (amHost) {
              onStartGame();
            } else {
              onSetReady(true);
            }
          }}
          onLeaveRoom={onLeaveRoom}
        />
      )}
    </div>
  );
};
