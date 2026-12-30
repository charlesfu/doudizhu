import { sortCardsDesc } from '@doudizhu/shared';
import type {
  BidActionType,
  BidMode,
  Card,
  EvaluatedHand,
  MultiplierBreakdown,
  PersonalizedRoomState,
  PlayerRole,
  RoomPhase,
  SeatIndex,
  SeatPublicView,
  SeatTableAction,
  SettlementSummary,
} from '@doudizhu/shared';

export interface InternalSeatSlot {
  seat: SeatIndex;
  playerToken: string;
  nickname: string;
  isBot: boolean;
  online: boolean;
  ready: boolean;
  autoPlay: boolean;
  role: PlayerRole;
  hand: Card[];
  roomScore: number;
  lastAction: SeatTableAction;
  playCount: number;
}

export interface InternalRoomSnapshot {
  roomId: string;
  roomName: string;
  hasPassword: boolean;
  bidMode: BidMode;
  phase: RoomPhase;
  hostToken: string | null;
  seats: [InternalSeatSlot | null, InternalSeatSlot | null, InternalSeatSlot | null];
  holeCards: [Card, Card, Card] | null;
  landlordSeat: SeatIndex | null;
  currentTurn: SeatIndex | null;
  turnDeadlineMs: number | null;
  allowedBids: BidActionType[];
  lastValidPlay: { seat: SeatIndex; hand: EvaluatedHand } | null;
  multiplier: MultiplierBreakdown;
  redealCount: number;
  settlement: SettlementSummary | null;
}

/**
 * 为指定座位生成脱敏房间状态：
 * - 仅下发本家完整手牌，隐藏其余两家手牌（仅提供张数；FINISHED 阶段才公开剩余明牌）
 * - BIDDING 阶段隐藏 3 张底牌具体内容，定地主后（PLAYING / FINISHED）公开
 */
export function serializeRoomForSeat(
  snapshot: InternalRoomSnapshot,
  viewerSeat: SeatIndex
): PersonalizedRoomState {
  const viewerSlot = snapshot.seats[viewerSeat];
  const myHand = viewerSlot ? sortCardsDesc(viewerSlot.hand) : [];

  const seatViews = ([0, 1, 2] as SeatIndex[]).map((idx): SeatPublicView => {
    const slot = snapshot.seats[idx];
    if (!slot) {
      return {
        seat: idx,
        occupied: false,
        isBot: false,
        nickname: '等待入座',
        online: false,
        ready: false,
        autoPlay: false,
        isHost: false,
        role: null,
        cardCount: 0,
        roomScore: 0,
        lastAction: null,
      };
    }

    return {
      seat: idx,
      occupied: true,
      isBot: slot.isBot,
      nickname: slot.nickname,
      online: slot.online,
      ready: slot.ready,
      autoPlay: slot.autoPlay,
      isHost: !slot.isBot && slot.playerToken === snapshot.hostToken,
      role: slot.role,
      cardCount: slot.hand.length,
      roomScore: slot.roomScore,
      lastAction: slot.lastAction,
      revealedHand:
        snapshot.phase === 'FINISHED' ? sortCardsDesc(slot.hand) : undefined,
    };
  }) as [SeatPublicView, SeatPublicView, SeatPublicView];

  const publicHoleCards =
    snapshot.phase === 'PLAYING' || snapshot.phase === 'FINISHED'
      ? snapshot.holeCards
      : null;

  return {
    roomId: snapshot.roomId,
    roomName: snapshot.roomName,
    hasPassword: snapshot.hasPassword,
    bidMode: snapshot.bidMode,
    phase: snapshot.phase,
    mySeat: viewerSeat,
    myHand,
    seats: seatViews,
    holeCards: publicHoleCards,
    landlordSeat: snapshot.landlordSeat,
    currentTurn: snapshot.currentTurn,
    turnDeadlineMs: snapshot.turnDeadlineMs,
    allowedBids:
      snapshot.phase === 'BIDDING' && snapshot.currentTurn === viewerSeat
        ? snapshot.allowedBids
        : [],
    lastValidPlay: snapshot.lastValidPlay,
    multiplier: snapshot.multiplier,
    redealCount: snapshot.redealCount,
    settlement: snapshot.settlement,
  };
}
