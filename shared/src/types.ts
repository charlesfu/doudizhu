export type CardSuit = 'spade' | 'heart' | 'club' | 'diamond' | 'joker';

/**
 * 3..10 = 3..10
 * 11 = J, 12 = Q, 13 = K, 14 = A, 15 = 2, 16 = 小王 (BJ), 17 = 大王 (RJ)
 */
export type CardRank =
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17;

export interface Card {
  id: string;
  rank: CardRank;
  suit: CardSuit;
  label: string;
}

export type HandType =
  | 'SINGLE'
  | 'PAIR'
  | 'TRIO'
  | 'TRIO_SINGLE'
  | 'TRIO_PAIR'
  | 'STRAIGHT'
  | 'CONSECUTIVE_PAIRS'
  | 'AIRPLANE'
  | 'AIRPLANE_SINGLES'
  | 'AIRPLANE_PAIRS'
  | 'FOUR_TWO_SINGLES'
  | 'FOUR_TWO_PAIRS'
  | 'BOMB'
  | 'ROCKET';

export interface EvaluatedHand {
  type: HandType;
  mainRank: CardRank;
  sequenceLength: number;
  cardCount: number;
  cards: Card[];
  label: string;
}

export type BidMode = 'grab' | 'score';

export type RoomPhase = 'WAITING' | 'BIDDING' | 'PLAYING' | 'FINISHED';

export type SeatIndex = 0 | 1 | 2;

export type PlayerRole = 'LANDLORD' | 'FARMER' | null;

export type BidActionType =
  | 'CALL'
  | 'NO_CALL'
  | 'GRAB'
  | 'NO_GRAB'
  | 'SCORE_1'
  | 'SCORE_2'
  | 'SCORE_3'
  | 'PASS_SCORE';

export type SeatTableAction =
  | { kind: 'BID'; action: BidActionType; label: string }
  | { kind: 'PLAY'; hand: EvaluatedHand }
  | { kind: 'PASS'; label: string }
  | null;

export interface SeatPublicView {
  seat: SeatIndex;
  occupied: boolean;
  isBot: boolean;
  nickname: string;
  online: boolean;
  ready: boolean;
  autoPlay: boolean;
  isHost: boolean;
  role: PlayerRole;
  cardCount: number;
  roomScore: number;
  lastAction: SeatTableAction;
  /** 仅在 FINISHED 阶段揭晓各座位剩余明牌，对局中为 undefined */
  revealedHand?: Card[];
}

export interface MultiplierBreakdown {
  baseScore: number;
  grabMultiplier: number;
  bombCount: number;
  isSpring: boolean;
  isAntiSpring: boolean;
  totalMultiplier: number;
}

export interface SettlementSummary {
  winnerRole: 'LANDLORD' | 'FARMER';
  landlordSeat: SeatIndex;
  breakdown: MultiplierBreakdown;
  seatDeltas: [number, number, number];
  seatTotals: [number, number, number];
}

export interface PersonalizedRoomState {
  roomId: string;
  roomName: string;
  hasPassword: boolean;
  bidMode: BidMode;
  phase: RoomPhase;
  mySeat: SeatIndex;
  myHand: Card[];
  seats: [SeatPublicView, SeatPublicView, SeatPublicView];
  /** 定地主前为 null（背面占位），定地主后公开 3 张底牌 */
  holeCards: [Card, Card, Card] | null;
  landlordSeat: SeatIndex | null;
  currentTurn: SeatIndex | null;
  turnDeadlineMs: number | null;
  /** 当前允许的叫牌选项（仅在 BIDDING 阶段且轮到当前回合时有意义） */
  allowedBids: BidActionType[];
  /** 当前桌面上待压制的最新有效出牌；若由自己领先或新一轮首出，前端可自由出牌 */
  lastValidPlay: {
    seat: SeatIndex;
    hand: EvaluatedHand;
  } | null;
  multiplier: MultiplierBreakdown;
  redealCount: number;
  settlement: SettlementSummary | null;
}

export interface PublicRoomSummary {
  roomId: string;
  roomName: string;
  bidMode: BidMode;
  playerCount: number;
  botCount: number;
  hostNickname: string;
}
