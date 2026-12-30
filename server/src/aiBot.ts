import {
  evaluateHand,
  generateHints,
  type BidActionType,
  type Card,
  type CardRank,
  type EvaluatedHand,
  type SeatIndex,
} from '@doudizhu/shared';

/**
 * 评估手牌控场强度，用于 AI 决定叫地主 / 抢地主 / 叫分
 */
export function evaluateHandStrength(hand: readonly Card[]): number {
  const counts = new Map<CardRank, number>();
  for (const c of hand) {
    counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  }

  let score = 0;
  if (counts.has(17)) score += 4.0; // 大王
  if (counts.has(16)) score += 3.0; // 小王
  if (counts.has(16) && counts.has(17)) score += 2.0; // 王炸额外加成

  const twos = counts.get(15) ?? 0;
  score += twos * 2.0;

  const aces = counts.get(14) ?? 0;
  score += aces * 0.8;

  for (const [rank, count] of counts.entries()) {
    if (count === 4) {
      score += rank >= 14 ? 5.5 : 4.5;
    } else if (count === 3) {
      score += 0.8;
    }
  }

  return score;
}

export function decideBotBid(
  hand: readonly Card[],
  allowedBids: readonly BidActionType[],
  currentGrabMultiplier: number
): BidActionType {
  const strength = evaluateHandStrength(hand);

  // 欢乐抢地主模式
  if (allowedBids.includes('CALL')) {
    return strength >= 4.5 ? 'CALL' : 'NO_CALL';
  }
  if (allowedBids.includes('GRAB')) {
    const threshold = currentGrabMultiplier >= 4 ? 7.8 : 5.8;
    return strength >= threshold ? 'GRAB' : 'NO_GRAB';
  }

  // 经典叫分模式
  if (strength >= 8.0 && allowedBids.includes('SCORE_3')) {
    return 'SCORE_3';
  }
  if (strength >= 6.0 && allowedBids.includes('SCORE_2')) {
    return 'SCORE_2';
  }
  if (strength >= 4.2 && allowedBids.includes('SCORE_1')) {
    return 'SCORE_1';
  }

  return allowedBids.includes('PASS_SCORE')
    ? 'PASS_SCORE'
    : allowedBids[allowedBids.length - 1]!;
}

export interface BotPlayContext {
  mySeat: SeatIndex;
  myHand: readonly Card[];
  landlordSeat: SeatIndex;
  lastValidPlay: { seat: SeatIndex; hand: EvaluatedHand } | null;
  seatCardCounts: [number, number, number];
}

export function decideBotPlay(ctx: BotPlayContext): Card[] | 'PASS' {
  const { mySeat, myHand, landlordSeat, lastValidPlay, seatCardCounts } = ctx;
  const isLeading = !lastValidPlay || lastValidPlay.seat === mySeat;

  if (isLeading) {
    const leadHints = generateHints(myHand, null);
    if (leadHints.length === 0) {
      return myHand.length > 0 ? [myHand[myHand.length - 1]!] : 'PASS';
    }
    return leadHints[0]!;
  }

  const target = lastValidPlay.hand;
  const candidates = generateHints(myHand, target);
  if (candidates.length === 0) {
    return 'PASS';
  }

  // 如果能一手出完直接获胜，毫不犹豫直接出！
  for (const cand of candidates) {
    if (cand.length === myHand.length) {
      return cand;
    }
  }

  const amLandlord = mySeat === landlordSeat;
  const leaderIsTeammate = !amLandlord && lastValidPlay.seat !== landlordSeat;

  if (leaderIsTeammate) {
    const teammateRemaining = seatCardCounts[lastValidPlay.seat];
    // 队友快走完了，绝不拦队友牌
    if (teammateRemaining <= 2) {
      return 'PASS';
    }
    // 队友已经出了较大的牌（Q 及以上）或多张复合牌，顺水推舟让队友继续控场
    if (target.mainRank >= 12 || target.cardCount >= 4) {
      return 'PASS';
    }
    // 队友出小单/小对时，仅在自己有不大于 K 的顺手牌（非炸弹/非2/非王）时接牌过渡
    const firstEval = evaluateHand(candidates[0]!);
    if (
      firstEval &&
      firstEval.type !== 'BOMB' &&
      firstEval.type !== 'ROCKET' &&
      firstEval.mainRank <= 13
    ) {
      return candidates[0]!;
    }
    return 'PASS';
  }

  // 对手领先（地主压农民 或 农民压地主）
  const firstChoice = candidates[0]!;
  const firstEval = evaluateHand(firstChoice);
  if (!firstEval) return 'PASS';

  const enemyRemaining = seatCardCounts[lastValidPlay.seat];
  const isUsingBombAgainstNonBomb =
    (firstEval.type === 'BOMB' || firstEval.type === 'ROCKET') &&
    target.type !== 'BOMB';

  // 若需要动用炸弹/王炸去炸对手的普通牌：对手牌还很多且自己手牌也还多时先忍一手保留炸弹
  if (
    isUsingBombAgainstNonBomb &&
    enemyRemaining > 5 &&
    myHand.length > 6
  ) {
    return 'PASS';
  }

  return firstChoice;
}
