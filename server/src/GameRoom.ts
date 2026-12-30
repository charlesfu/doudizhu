import {
  canBeat,
  createDeck,
  evaluateHand,
  generateHints,
  shuffleCards,
  sortCardsDesc,
  type BidActionType,
  type BidMode,
  type Card,
  type EvaluatedHand,
  type MultiplierBreakdown,
  type PersonalizedRoomState,
  type RoomPhase,
  type SeatIndex,
  type SettlementSummary,
} from '@doudizhu/shared';
import { decideBotBid, decideBotPlay } from './aiBot.js';
import {
  serializeRoomForSeat,
  type InternalRoomSnapshot,
  type InternalSeatSlot,
} from './serializer.js';

export interface RoomTimerConfig {
  enabled: boolean;
  bidTimeoutMs: number;
  playTimeoutMs: number;
  cannotBeatTimeoutMs: number;
  botDelayMs: number;
  autoPlayDelayMs: number;
}

export const DEFAULT_TIMER_CONFIG: RoomTimerConfig = {
  enabled: true,
  bidTimeoutMs: 20_000,
  playTimeoutMs: 30_000,
  cannotBeatTimeoutMs: 15_000,
  botDelayMs: 900,
  autoPlayDelayMs: 1_200,
};

const BOT_NAMES = ['阿福 (AI)', '翠花 (AI)', '铁柱 (AI)'];

export interface GameRoomCallbacks {
  onStateChange: (room: GameRoom) => void;
  onNotice?: (room: GameRoom, message: string, targetToken?: string) => void;
  onPlayerKicked?: (room: GameRoom, kickedToken: string, reason: string) => void;
  onLobbyChanged?: () => void;
}

interface GrabBidContext {
  mode: 'grab';
  startSeat: SeatIndex;
  stage: 'CALLING' | 'GRABBING';
  callOrder: SeatIndex[];
  callCursor: number;
  noCallSeats: Set<SeatIndex>;
  firstCaller: SeatIndex | null;
  lastBidder: SeatIndex | null;
  grabQueue: SeatIndex[];
  someoneGrabbed: boolean;
  finalChanceGiven: boolean;
}

interface ScoreBidContext {
  mode: 'score';
  startSeat: SeatIndex;
  callOrder: SeatIndex[];
  callCursor: number;
  highestScore: 0 | 1 | 2 | 3;
  highestBidder: SeatIndex | null;
}

type BidContext = GrabBidContext | ScoreBidContext;

export class GameRoom {
  public readonly roomId: string;
  public readonly roomName: string;
  public readonly hasPassword: boolean;
  public readonly bidMode: BidMode;
  public phase: RoomPhase = 'WAITING';
  public hostToken: string | null = null;
  public lastActivityMs: number = Date.now();

  private readonly passwordVerifier: ((input?: string) => boolean) | null;
  private readonly timers: RoomTimerConfig;
  private readonly callbacks: GameRoomCallbacks;
  private readonly rng: () => number;

  private seats: [
    InternalSeatSlot | null,
    InternalSeatSlot | null,
    InternalSeatSlot | null,
  ] = [null, null, null];

  private holeCards: [Card, Card, Card] | null = null;
  private landlordSeat: SeatIndex | null = null;
  private currentTurn: SeatIndex | null = null;
  private turnDeadlineMs: number | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;

  private bidContext: BidContext | null = null;
  private redealCount = 0;
  private nextStartSeat: SeatIndex = 0;

  private lastValidPlay: { seat: SeatIndex; hand: EvaluatedHand } | null = null;
  private consecutivePasses = 0;

  private baseScore = 1;
  private grabMultiplier = 1;
  private bombCount = 0;
  private isSpring = false;
  private isAntiSpring = false;
  private settlement: SettlementSummary | null = null;

  constructor(options: {
    roomId: string;
    roomName: string;
    hasPassword: boolean;
    passwordVerifier: ((input?: string) => boolean) | null;
    bidMode: BidMode;
    callbacks: GameRoomCallbacks;
    timers?: Partial<RoomTimerConfig>;
    rng?: () => number;
  }) {
    this.roomId = options.roomId;
    this.roomName = options.roomName;
    this.hasPassword = options.hasPassword;
    this.passwordVerifier = options.passwordVerifier;
    this.bidMode = options.bidMode;
    this.callbacks = options.callbacks;
    this.timers = { ...DEFAULT_TIMER_CONFIG, ...options.timers };
    this.rng = options.rng ?? Math.random;
    this.nextStartSeat = Math.floor(this.rng() * 3) as SeatIndex;
  }

  public verifyPassword(password?: string): boolean {
    if (!this.hasPassword || !this.passwordVerifier) {
      return true;
    }
    return this.passwordVerifier(password);
  }

  public getOccupiedCount(): number {
    return this.seats.filter((s) => s !== null).length;
  }

  public getHumanAndBotCounts(): { playerCount: number; botCount: number } {
    let playerCount = 0;
    let botCount = 0;
    for (const s of this.seats) {
      if (!s) continue;
      if (s.isBot) botCount++;
      else playerCount++;
    }
    return { playerCount, botCount };
  }

  public getOnlineHumanCount(): number {
    return this.seats.filter((s) => s && !s.isBot && s.online).length;
  }

  public getTotalHumanCount(): number {
    return this.seats.filter((s) => s && !s.isBot).length;
  }

  public getHostNickname(): string {
    const host = this.seats.find(
      (s) => s && !s.isBot && s.playerToken === this.hostToken
    );
    return host?.nickname ?? '房主';
  }

  public findSeatByToken(playerToken: string): SeatIndex | null {
    for (const idx of [0, 1, 2] as SeatIndex[]) {
      if (this.seats[idx]?.playerToken === playerToken) {
        return idx;
      }
    }
    return null;
  }

  public getStateForSeat(seat: SeatIndex): PersonalizedRoomState {
    const snapshot: InternalRoomSnapshot = {
      roomId: this.roomId,
      roomName: this.roomName,
      hasPassword: this.hasPassword,
      bidMode: this.bidMode,
      phase: this.phase,
      hostToken: this.hostToken,
      seats: this.seats,
      holeCards: this.holeCards,
      landlordSeat: this.landlordSeat,
      currentTurn: this.currentTurn,
      turnDeadlineMs: this.turnDeadlineMs,
      allowedBids: this.getAllowedBids(),
      lastValidPlay: this.lastValidPlay,
      multiplier: this.getMultiplierBreakdown(),
      redealCount: this.redealCount,
      settlement: this.settlement,
    };
    return serializeRoomForSeat(snapshot, seat);
  }

  public getHumanTokens(): Array<{ token: string; seat: SeatIndex }> {
    const list: Array<{ token: string; seat: SeatIndex }> = [];
    for (const idx of [0, 1, 2] as SeatIndex[]) {
      const slot = this.seats[idx];
      if (slot && !slot.isBot) {
        list.push({ token: slot.playerToken, seat: idx });
      }
    }
    return list;
  }

  public joinOrReconnectPlayer(
    playerToken: string,
    nickname: string
  ): { ok: true; seat: SeatIndex; reconnected: boolean } | { ok: false; error: string } {
    this.touch();
    const existingSeat = this.findSeatByToken(playerToken);
    if (existingSeat !== null) {
      const slot = this.seats[existingSeat]!;
      slot.online = true;
      slot.nickname = nickname || slot.nickname;
      if (slot.autoPlay) {
        slot.autoPlay = false;
      }
      this.emitState();
      return { ok: true, seat: existingSeat, reconnected: true };
    }

    if (this.phase !== 'WAITING') {
      return { ok: false, error: '该房间牌局已开始，暂时无法加入新玩家' };
    }

    const emptySeat = ([0, 1, 2] as SeatIndex[]).find(
      (idx) => this.seats[idx] === null
    );
    if (emptySeat === undefined) {
      return { ok: false, error: '房间人数已满（3/3）' };
    }

    this.seats[emptySeat] = {
      seat: emptySeat,
      playerToken,
      nickname,
      isBot: false,
      online: true,
      ready: false,
      autoPlay: false,
      role: null,
      hand: [],
      roomScore: 0,
      lastAction: null,
      playCount: 0,
    };

    if (!this.hostToken) {
      this.hostToken = playerToken;
      // 房主默认准备就绪，减少多点一次的繁琐操作
      this.seats[emptySeat]!.ready = true;
    }

    this.emitState();
    this.callbacks.onLobbyChanged?.();
    return { ok: true, seat: emptySeat, reconnected: false };
  }

  public handleDisconnect(playerToken: string): void {
    this.touch();
    const seat = this.findSeatByToken(playerToken);
    if (seat === null) return;
    const slot = this.seats[seat];
    if (!slot || slot.isBot) return;

    slot.online = false;

    // 若在对局中断线且正轮到该玩家，切换托管并缩短等待，避免卡住其余玩家
    if (this.phase === 'BIDDING' || this.phase === 'PLAYING') {
      slot.autoPlay = true;
      if (this.currentTurn === seat) {
        this.scheduleCurrentTurnTimer();
      }
    }

    this.emitState();
  }

  public leaveRoom(
    playerToken: string
  ): { left: boolean; roomShouldClose: boolean } {
    this.touch();
    const seat = this.findSeatByToken(playerToken);
    if (seat === null) {
      return { left: false, roomShouldClose: this.getTotalHumanCount() === 0 };
    }

    // 若对局正在进行，主动退出将该座位无缝转为 AI 托管代打完本局，不破坏朋友对局；局末再清理或保留为 AI
    if (this.phase === 'BIDDING' || this.phase === 'PLAYING') {
      const slot = this.seats[seat]!;
      slot.isBot = true;
      slot.online = true;
      slot.autoPlay = false;
      slot.playerToken = `bot-${seat}-${Date.now()}`;
      slot.nickname = `${slot.nickname} (AI代打)`;
      this.reassignHostIfNeeded(playerToken);

      if (this.getTotalHumanCount() === 0) {
        this.clearTurnTimer();
        return { left: true, roomShouldClose: true };
      }

      this.emitState();
      if (this.currentTurn === seat) {
        this.scheduleCurrentTurnTimer();
      }
      return { left: true, roomShouldClose: false };
    }

    this.seats[seat] = null;
    this.reassignHostIfNeeded(playerToken);

    if (this.getTotalHumanCount() === 0) {
      this.clearTurnTimer();
      return { left: true, roomShouldClose: true };
    }

    // 若原本处于 FINISHED 阶段有人离开，自动回到 WAITING 状态以便重新组人
    if (this.phase === 'FINISHED') {
      this.resetToWaiting();
    }

    this.emitState();
    this.callbacks.onLobbyChanged?.();
    return { left: true, roomShouldClose: false };
  }

  private reassignHostIfNeeded(previousToken: string): void {
    if (this.hostToken !== previousToken) return;
    const nextHuman = this.seats.find((s) => s && !s.isBot);
    this.hostToken = nextHuman ? nextHuman.playerToken : null;
    if (nextHuman && this.phase === 'WAITING') {
      nextHuman.ready = true;
    }
  }

  public setReady(playerToken: string, ready: boolean): { ok: boolean; error?: string } {
    this.touch();
    if (this.phase !== 'WAITING' && this.phase !== 'FINISHED') {
      return { ok: false, error: '当前正在对局中' };
    }
    const seat = this.findSeatByToken(playerToken);
    if (seat === null) return { ok: false, error: '未在座位上' };

    if (this.phase === 'FINISHED') {
      this.resetToWaiting();
    }

    this.seats[seat]!.ready = ready;
    this.emitState();
    return { ok: true };
  }

  public addBot(
    requesterToken: string,
    targetSeat?: SeatIndex
  ): { ok: boolean; error?: string } {
    this.touch();
    if (requesterToken !== this.hostToken) {
      return { ok: false, error: '只有房主可以添加 AI 机器人' };
    }
    if (this.phase === 'FINISHED') {
      this.resetToWaiting();
    }
    if (this.phase !== 'WAITING') {
      return { ok: false, error: '对局进行中无法添加 AI' };
    }

    const seat =
      targetSeat !== undefined && this.seats[targetSeat] === null
        ? targetSeat
        : ([0, 1, 2] as SeatIndex[]).find((idx) => this.seats[idx] === null);

    if (seat === undefined) {
      return { ok: false, error: '没有空闲座位可添加 AI' };
    }

    const usedNames = new Set(this.seats.map((s) => s?.nickname));
    const botName =
      BOT_NAMES.find((name) => !usedNames.has(name)) ?? `机器人${seat + 1}号`;

    this.seats[seat] = {
      seat,
      playerToken: `bot-seat-${seat}-${Date.now()}`,
      nickname: botName,
      isBot: true,
      online: true,
      ready: true,
      autoPlay: false,
      role: null,
      hand: [],
      roomScore: 0,
      lastAction: null,
      playCount: 0,
    };

    this.emitState();
    this.callbacks.onLobbyChanged?.();
    return { ok: true };
  }

  public removeBot(
    requesterToken: string,
    seat: SeatIndex
  ): { ok: boolean; error?: string } {
    this.touch();
    if (requesterToken !== this.hostToken) {
      return { ok: false, error: '只有房主可以移除 AI 机器人' };
    }
    if (this.phase === 'FINISHED') {
      this.resetToWaiting();
    }
    if (this.phase !== 'WAITING') {
      return { ok: false, error: '对局进行中无法移除 AI' };
    }
    const slot = this.seats[seat];
    if (!slot || !slot.isBot) {
      return { ok: false, error: '该座位不是 AI 机器人' };
    }

    this.seats[seat] = null;
    this.emitState();
    this.callbacks.onLobbyChanged?.();
    return { ok: true };
  }

  public kickPlayer(
    requesterToken: string,
    seat: SeatIndex
  ): { ok: boolean; error?: string } {
    this.touch();
    if (requesterToken !== this.hostToken) {
      return { ok: false, error: '只有房主可以移出玩家' };
    }
    if (this.phase === 'FINISHED') {
      this.resetToWaiting();
    }
    if (this.phase !== 'WAITING') {
      return { ok: false, error: '对局进行中无法移出玩家' };
    }
    const slot = this.seats[seat];
    if (!slot) return { ok: false, error: '该座位为空' };
    if (slot.playerToken === requesterToken) {
      return { ok: false, error: '不能移出自己' };
    }
    if (slot.isBot) {
      return this.removeBot(requesterToken, seat);
    }

    const kickedToken = slot.playerToken;
    this.seats[seat] = null;
    this.callbacks.onPlayerKicked?.(this, kickedToken, '你已被房主移出房间');
    this.emitState();
    this.callbacks.onLobbyChanged?.();
    return { ok: true };
  }

  public startGame(requesterToken: string): { ok: boolean; error?: string } {
    this.touch();
    if (requesterToken !== this.hostToken) {
      return { ok: false, error: '只有房主可以开始游戏' };
    }
    if (this.phase === 'FINISHED') {
      this.resetToWaiting();
      // 房主点再来一局开局时，若另外两人也是 AI 或已准备则可直接开
      const hostSeat = this.findSeatByToken(requesterToken);
      if (hostSeat !== null) {
        this.seats[hostSeat]!.ready = true;
      }
    }
    if (this.phase !== 'WAITING') {
      return { ok: false, error: '牌局已经在进行中' };
    }
    if (this.getOccupiedCount() < 3) {
      return {
        ok: false,
        error: '还差玩家未入座，可邀请好友或点击空位“+ 添加 AI”补齐 3 人',
      };
    }

    // 房主点击开始游戏视作房主已准备
    const hostSeat = this.findSeatByToken(requesterToken);
    if (hostSeat !== null) {
      this.seats[hostSeat]!.ready = true;
    }

    const unready = this.seats.find((s) => s && !s.isBot && !s.ready);
    if (unready) {
      return { ok: false, error: `等待玩家「${unready.nickname}」点击准备` };
    }

    this.redealCount = 0;
    this.dealAndEnterBidding();
    this.callbacks.onLobbyChanged?.();
    return { ok: true };
  }

  public setAutoPlay(
    playerToken: string,
    autoPlay: boolean
  ): { ok: boolean; error?: string } {
    this.touch();
    const seat = this.findSeatByToken(playerToken);
    if (seat === null) return { ok: false, error: '未在房间内' };
    const slot = this.seats[seat]!;
    slot.autoPlay = autoPlay;
    this.emitState();
    if (autoPlay && this.currentTurn === seat) {
      this.scheduleCurrentTurnTimer();
    }
    return { ok: true };
  }

  private resetToWaiting(): void {
    this.clearTurnTimer();
    this.phase = 'WAITING';
    this.holeCards = null;
    this.landlordSeat = null;
    this.currentTurn = null;
    this.turnDeadlineMs = null;
    this.bidContext = null;
    this.lastValidPlay = null;
    this.consecutivePasses = 0;
    this.settlement = null;
    this.baseScore = 1;
    this.grabMultiplier = 1;
    this.bombCount = 0;
    this.isSpring = false;
    this.isAntiSpring = false;

    for (const slot of this.seats) {
      if (!slot) continue;
      slot.hand = [];
      slot.role = null;
      slot.lastAction = null;
      slot.playCount = 0;
      slot.autoPlay = false;
      slot.ready = slot.isBot || slot.playerToken === this.hostToken;
    }
  }

  private dealAndEnterBidding(customDeck?: Card[]): void {
    this.clearTurnTimer();
    const deck = customDeck ? [...customDeck] : shuffleCards(createDeck(), this.rng);

    const s0 = sortCardsDesc(deck.slice(0, 17));
    const s1 = sortCardsDesc(deck.slice(17, 34));
    const s2 = sortCardsDesc(deck.slice(34, 51));
    this.holeCards = [deck[51]!, deck[52]!, deck[53]!];

    const hands = [s0, s1, s2];
    for (const idx of [0, 1, 2] as SeatIndex[]) {
      const slot = this.seats[idx]!;
      slot.hand = hands[idx]!;
      slot.role = null;
      slot.lastAction = null;
      slot.playCount = 0;
    }

    this.phase = 'BIDDING';
    this.landlordSeat = null;
    this.lastValidPlay = null;
    this.consecutivePasses = 0;
    this.settlement = null;
    this.baseScore = 1;
    this.grabMultiplier = 1;
    this.bombCount = 0;
    this.isSpring = false;
    this.isAntiSpring = false;

    const startSeat = this.nextStartSeat;
    this.nextStartSeat = ((startSeat + 1) % 3) as SeatIndex;
    const callOrder: SeatIndex[] = [
      startSeat,
      ((startSeat + 1) % 3) as SeatIndex,
      ((startSeat + 2) % 3) as SeatIndex,
    ];

    if (this.bidMode === 'grab') {
      this.bidContext = {
        mode: 'grab',
        startSeat,
        stage: 'CALLING',
        callOrder,
        callCursor: 0,
        noCallSeats: new Set<SeatIndex>(),
        firstCaller: null,
        lastBidder: null,
        grabQueue: [],
        someoneGrabbed: false,
        finalChanceGiven: false,
      };
    } else {
      this.bidContext = {
        mode: 'score',
        startSeat,
        callOrder,
        callCursor: 0,
        highestScore: 0,
        highestBidder: null,
      };
    }

    this.currentTurn = startSeat;
    this.scheduleCurrentTurnTimer();
    this.emitState();
  }

  public getAllowedBids(): BidActionType[] {
    if (this.phase !== 'BIDDING' || !this.bidContext) return [];
    if (this.bidContext.mode === 'grab') {
      return this.bidContext.stage === 'CALLING'
        ? ['CALL', 'NO_CALL']
        : ['GRAB', 'NO_GRAB'];
    }
    const hs = this.bidContext.highestScore;
    const list: BidActionType[] = [];
    if (hs < 1) list.push('SCORE_1');
    if (hs < 2) list.push('SCORE_2');
    if (hs < 3) list.push('SCORE_3');
    list.push('PASS_SCORE');
    return list;
  }

  public submitBidByToken(
    playerToken: string,
    action: BidActionType
  ): { ok: boolean; error?: string } {
    const seat = this.findSeatByToken(playerToken);
    if (seat === null) return { ok: false, error: '未在房间内' };
    return this.submitBid(seat, action, false);
  }

  public submitBid(
    seat: SeatIndex,
    action: BidActionType,
    isAuto = false
  ): { ok: boolean; error?: string } {
    this.touch();
    if (this.phase !== 'BIDDING' || !this.bidContext) {
      return { ok: false, error: '当前不在叫地主阶段' };
    }
    if (this.currentTurn !== seat) {
      return { ok: false, error: '还没轮到你叫牌' };
    }
    const allowed = this.getAllowedBids();
    if (!allowed.includes(action)) {
      return { ok: false, error: '非法的叫牌操作' };
    }

    const slot = this.seats[seat]!;
    if (!isAuto && !slot.isBot && slot.autoPlay) {
      slot.autoPlay = false;
    }

    const BID_LABELS: Record<BidActionType, string> = {
      CALL: '叫地主',
      NO_CALL: '不叫',
      GRAB: '抢地主',
      NO_GRAB: '不抢',
      SCORE_1: '1 分',
      SCORE_2: '2 分',
      SCORE_3: '3 分',
      PASS_SCORE: '不叫',
    };
    slot.lastAction = { kind: 'BID', action, label: BID_LABELS[action] };

    if (this.bidContext.mode === 'grab') {
      this.advanceGrabBidding(seat, action);
    } else {
      this.advanceScoreBidding(seat, action);
    }

    return { ok: true };
  }

  private advanceGrabBidding(seat: SeatIndex, action: BidActionType): void {
    const ctx = this.bidContext as GrabBidContext;

    if (ctx.stage === 'CALLING') {
      if (action === 'NO_CALL') {
        ctx.noCallSeats.add(seat);
        ctx.callCursor++;
        if (ctx.callCursor >= 3) {
          this.handleAllPassedBidding(ctx.startSeat);
          return;
        }
        this.currentTurn = ctx.callOrder[ctx.callCursor]!;
        this.scheduleCurrentTurnTimer();
        this.emitState();
        return;
      }

      // action === 'CALL'
      ctx.firstCaller = seat;
      ctx.lastBidder = seat;
      this.grabMultiplier = 1;

      const candidates: SeatIndex[] = [
        ((seat + 1) % 3) as SeatIndex,
        ((seat + 2) % 3) as SeatIndex,
      ];
      ctx.grabQueue = candidates.filter((s) => !ctx.noCallSeats.has(s));

      if (ctx.grabQueue.length === 0) {
        this.assignLandlord(seat);
        return;
      }

      ctx.stage = 'GRABBING';
      this.currentTurn = ctx.grabQueue.shift()!;
      this.scheduleCurrentTurnTimer();
      this.emitState();
      return;
    }

    // stage === 'GRABBING'
    if (action === 'GRAB') {
      this.grabMultiplier *= 2;
      ctx.lastBidder = seat;
      ctx.someoneGrabbed = true;
    }

    if (ctx.grabQueue.length > 0) {
      this.currentTurn = ctx.grabQueue.shift()!;
      this.scheduleCurrentTurnTimer();
      this.emitState();
      return;
    }

    if (ctx.someoneGrabbed && !ctx.finalChanceGiven && ctx.firstCaller !== null) {
      ctx.finalChanceGiven = true;
      this.currentTurn = ctx.firstCaller;
      this.scheduleCurrentTurnTimer();
      this.emitState();
      return;
    }

    this.assignLandlord(ctx.lastBidder!);
  }

  private advanceScoreBidding(seat: SeatIndex, action: BidActionType): void {
    const ctx = this.bidContext as ScoreBidContext;

    if (action === 'SCORE_1') {
      ctx.highestScore = 1;
      ctx.highestBidder = seat;
    } else if (action === 'SCORE_2') {
      ctx.highestScore = 2;
      ctx.highestBidder = seat;
    } else if (action === 'SCORE_3') {
      ctx.highestScore = 3;
      ctx.highestBidder = seat;
      this.baseScore = 3;
      this.assignLandlord(seat);
      return;
    }

    ctx.callCursor++;
    if (ctx.callCursor < 3) {
      this.currentTurn = ctx.callOrder[ctx.callCursor]!;
      this.scheduleCurrentTurnTimer();
      this.emitState();
      return;
    }

    if (ctx.highestBidder !== null && ctx.highestScore > 0) {
      this.baseScore = ctx.highestScore;
      this.assignLandlord(ctx.highestBidder);
    } else {
      this.handleAllPassedBidding(ctx.startSeat);
    }
  }

  private handleAllPassedBidding(startSeat: SeatIndex): void {
    this.redealCount++;
    if (this.redealCount >= 3) {
      this.baseScore = 1;
      this.grabMultiplier = 1;
      this.callbacks.onNotice?.(
        this,
        '连续 3 次无人叫地主，按规则由首叫位直接担任地主！'
      );
      this.assignLandlord(startSeat);
      return;
    }

    this.callbacks.onNotice?.(
      this,
      `3 人均未叫地主，正在重新洗牌发牌（第 ${this.redealCount}/3 次）`
    );
    this.dealAndEnterBidding();
  }

  private assignLandlord(landlordSeat: SeatIndex): void {
    this.clearTurnTimer();
    this.phase = 'PLAYING';
    this.landlordSeat = landlordSeat;
    this.bidContext = null;

    for (const idx of [0, 1, 2] as SeatIndex[]) {
      const slot = this.seats[idx]!;
      slot.role = idx === landlordSeat ? 'LANDLORD' : 'FARMER';
      slot.lastAction = null;
      if (idx === landlordSeat && this.holeCards) {
        slot.hand = sortCardsDesc([...slot.hand, ...this.holeCards]);
      }
    }

    this.currentTurn = landlordSeat;
    this.lastValidPlay = null;
    this.consecutivePasses = 0;

    this.scheduleCurrentTurnTimer();
    this.emitState();
  }

  public playCardsByToken(
    playerToken: string,
    cardIds: readonly string[]
  ): { ok: boolean; error?: string } {
    const seat = this.findSeatByToken(playerToken);
    if (seat === null) return { ok: false, error: '未在房间内' };
    return this.playCards(seat, cardIds, false);
  }

  public playCards(
    seat: SeatIndex,
    cardIds: readonly string[],
    isAuto = false
  ): { ok: boolean; error?: string } {
    this.touch();
    if (this.phase !== 'PLAYING') {
      return { ok: false, error: '当前不在出牌阶段' };
    }
    if (this.currentTurn !== seat) {
      return { ok: false, error: '还没轮到你出牌' };
    }
    if (cardIds.length === 0) {
      return { ok: false, error: '请先选择要出的扑克牌' };
    }

    const slot = this.seats[seat]!;
    const uniqueIds = new Set(cardIds);
    if (uniqueIds.size !== cardIds.length) {
      return { ok: false, error: '所选扑克牌包含重复项' };
    }

    const selectedCards: Card[] = [];
    for (const id of uniqueIds) {
      const found = slot.hand.find((c) => c.id === id);
      if (!found) {
        return { ok: false, error: '所选扑克牌不在你的手牌中' };
      }
      selectedCards.push(found);
    }

    const evaluated = evaluateHand(selectedCards);
    if (!evaluated) {
      return { ok: false, error: '所选牌不符合斗地主合法牌型' };
    }

    const targetHand =
      this.lastValidPlay && this.lastValidPlay.seat !== seat
        ? this.lastValidPlay.hand
        : null;

    if (!canBeat(evaluated, targetHand)) {
      return { ok: false, error: '所选牌无法压过上家牌型' };
    }

    if (!isAuto && !slot.isBot && slot.autoPlay) {
      slot.autoPlay = false;
    }

    // 扣除手牌
    slot.hand = slot.hand.filter((c) => !uniqueIds.has(c.id));
    slot.playCount++;
    slot.lastAction = { kind: 'PLAY', hand: evaluated };

    // 若新一轮自由领出，清空其余两家上轮遗留桌面气泡，保持牌桌清爽清晰
    if (targetHand === null) {
      for (const idx of [0, 1, 2] as SeatIndex[]) {
        if (idx !== seat && this.seats[idx]) {
          this.seats[idx]!.lastAction = null;
        }
      }
    }

    this.lastValidPlay = { seat, hand: evaluated };
    this.consecutivePasses = 0;

    if (evaluated.type === 'BOMB' || evaluated.type === 'ROCKET') {
      this.bombCount++;
    }

    // 检查是否出完获胜
    if (slot.hand.length === 0) {
      this.finishRound(seat);
      return { ok: true };
    }

    this.currentTurn = ((seat + 1) % 3) as SeatIndex;
    // 轮到下一家行动时，清掉下一家之前展示的旧出牌动作
    if (this.seats[this.currentTurn]) {
      this.seats[this.currentTurn]!.lastAction = null;
    }

    this.scheduleCurrentTurnTimer();
    this.emitState();
    return { ok: true };
  }

  public passTurnByToken(playerToken: string): { ok: boolean; error?: string } {
    const seat = this.findSeatByToken(playerToken);
    if (seat === null) return { ok: false, error: '未在房间内' };
    return this.passTurn(seat, false);
  }

  public passTurn(
    seat: SeatIndex,
    isAuto = false
  ): { ok: boolean; error?: string } {
    this.touch();
    if (this.phase !== 'PLAYING') {
      return { ok: false, error: '当前不在出牌阶段' };
    }
    if (this.currentTurn !== seat) {
      return { ok: false, error: '还没轮到你操作' };
    }
    if (!this.lastValidPlay || this.lastValidPlay.seat === seat) {
      return { ok: false, error: '当前由你首出，不能选择不出' };
    }

    const slot = this.seats[seat]!;
    if (!isAuto && !slot.isBot && slot.autoPlay) {
      slot.autoPlay = false;
    }

    slot.lastAction = { kind: 'PASS', label: '不出' };
    this.consecutivePasses++;

    const nextSeat = ((seat + 1) % 3) as SeatIndex;
    if (this.consecutivePasses >= 2 || nextSeat === this.lastValidPlay.seat) {
      // 其余两家均不要，回到领先者开启新一轮自由出牌
      this.lastValidPlay = null;
      this.consecutivePasses = 0;
    }

    this.currentTurn = nextSeat;
    if (this.seats[this.currentTurn]) {
      this.seats[this.currentTurn]!.lastAction = null;
    }

    this.scheduleCurrentTurnTimer();
    this.emitState();
    return { ok: true };
  }

  private finishRound(winnerSeat: SeatIndex): void {
    this.clearTurnTimer();
    this.phase = 'FINISHED';
    this.currentTurn = null;
    this.turnDeadlineMs = null;

    const landlordSeat = this.landlordSeat!;
    const winnerRole = winnerSeat === landlordSeat ? 'LANDLORD' : 'FARMER';

    const farmerSeats = ([0, 1, 2] as SeatIndex[]).filter(
      (idx) => idx !== landlordSeat
    );
    const totalFarmerPlays = farmerSeats.reduce<number>(
      (sum, idx) => sum + this.seats[idx]!.playCount,
      0
    );
    const landlordPlays = this.seats[landlordSeat]!.playCount;

    this.isSpring = winnerRole === 'LANDLORD' && totalFarmerPlays === 0;
    this.isAntiSpring = winnerRole === 'FARMER' && landlordPlays === 1;

    const breakdown = this.getMultiplierBreakdown();
    const unitDelta = breakdown.baseScore * breakdown.totalMultiplier;

    const seatDeltas: [number, number, number] = [0, 0, 0];
    const seatTotals: [number, number, number] = [0, 0, 0];

    for (const idx of [0, 1, 2] as SeatIndex[]) {
      const slot = this.seats[idx]!;
      const isLandlord = idx === landlordSeat;
      let delta = 0;
      if (winnerRole === 'LANDLORD') {
        delta = isLandlord ? 2 * unitDelta : -unitDelta;
      } else {
        delta = isLandlord ? -2 * unitDelta : unitDelta;
      }
      slot.roomScore += delta;
      slot.ready = slot.isBot;
      slot.autoPlay = false;
      seatDeltas[idx] = delta;
      seatTotals[idx] = slot.roomScore;
    }

    this.settlement = {
      winnerRole,
      landlordSeat,
      breakdown,
      seatDeltas,
      seatTotals,
    };

    this.emitState();
  }

  private getMultiplierBreakdown(): MultiplierBreakdown {
    const bombFactor = 2 ** this.bombCount;
    const springFactor = this.isSpring || this.isAntiSpring ? 2 : 1;
    const totalMultiplier = this.grabMultiplier * bombFactor * springFactor;

    return {
      baseScore: this.baseScore,
      grabMultiplier: this.grabMultiplier,
      bombCount: this.bombCount,
      isSpring: this.isSpring,
      isAntiSpring: this.isAntiSpring,
      totalMultiplier,
    };
  }

  private scheduleCurrentTurnTimer(): void {
    this.clearTurnTimer();
    if (!this.timers.enabled || this.currentTurn === null) {
      this.turnDeadlineMs = null;
      return;
    }
    if (this.phase !== 'BIDDING' && this.phase !== 'PLAYING') {
      this.turnDeadlineMs = null;
      return;
    }

    const seat = this.currentTurn;
    const slot = this.seats[seat];
    if (!slot) return;

    let delayMs: number;
    if (slot.isBot) {
      delayMs = this.timers.botDelayMs;
    } else if (slot.autoPlay || !slot.online) {
      delayMs = this.timers.autoPlayDelayMs;
    } else if (this.phase === 'BIDDING') {
      delayMs = this.timers.bidTimeoutMs;
    } else {
      const target =
        this.lastValidPlay && this.lastValidPlay.seat !== seat
          ? this.lastValidPlay.hand
          : null;
      const hasBeatingMove =
        target === null || generateHints(slot.hand, target).length > 0;
      delayMs = hasBeatingMove
        ? this.timers.playTimeoutMs
        : this.timers.cannotBeatTimeoutMs;
    }

    this.turnDeadlineMs = Date.now() + delayMs;
    this.turnTimer = setTimeout(() => {
      this.handleTurnTimeout(seat);
    }, delayMs);
  }

  private handleTurnTimeout(expectedSeat: SeatIndex): void {
    if (this.currentTurn !== expectedSeat) return;
    const slot = this.seats[expectedSeat];
    if (!slot) return;

    // 真人超时未操作：开启托管状态
    if (!slot.isBot && !slot.autoPlay) {
      slot.autoPlay = true;
    }

    if (this.phase === 'BIDDING') {
      const allowed = this.getAllowedBids();
      if (slot.isBot) {
        const bid = decideBotBid(slot.hand, allowed, this.grabMultiplier);
        this.submitBid(expectedSeat, bid, true);
      } else {
        // 真人超时保守选择不叫 / 不抢
        const fallback: BidActionType = allowed.includes('NO_CALL')
          ? 'NO_CALL'
          : allowed.includes('NO_GRAB')
            ? 'NO_GRAB'
            : 'PASS_SCORE';
        this.submitBid(expectedSeat, fallback, true);
      }
      return;
    }

    if (this.phase === 'PLAYING') {
      if (slot.isBot) {
        const decision = decideBotPlay({
          mySeat: expectedSeat,
          myHand: slot.hand,
          landlordSeat: this.landlordSeat!,
          lastValidPlay: this.lastValidPlay,
          seatCardCounts: [
            this.seats[0]!.hand.length,
            this.seats[1]!.hand.length,
            this.seats[2]!.hand.length,
          ],
        });
        if (decision === 'PASS') {
          this.passTurn(expectedSeat, true);
        } else {
          this.playCards(
            expectedSeat,
            decision.map((c) => c.id),
            true
          );
        }
      } else {
        // 真人托管代出：能过牌则过牌，必须首出则打最小推荐或最小单张
        const isLeading =
          !this.lastValidPlay || this.lastValidPlay.seat === expectedSeat;
        if (!isLeading) {
          this.passTurn(expectedSeat, true);
        } else {
          const leadHints = generateHints(slot.hand, null);
          const pick =
            leadHints.length > 0
              ? leadHints[0]!
              : [slot.hand[slot.hand.length - 1]!];
          this.playCards(
            expectedSeat,
            pick.map((c) => c.id),
            true
          );
        }
      }
    }
  }

  public destroy(): void {
    this.clearTurnTimer();
  }

  private clearTurnTimer(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
  }

  private touch(): void {
    this.lastActivityMs = Date.now();
  }

  private emitState(): void {
    this.callbacks.onStateChange(this);
  }

  /**
   * 仅供自动化测试固定发牌验证状态机流转
   */
  public __testStartWithDeck(deck: Card[], startSeat: SeatIndex = 0): void {
    this.nextStartSeat = startSeat;
    this.redealCount = 0;
    this.dealAndEnterBidding(deck);
  }
}
