import { describe, expect, it } from 'vitest';
import {
  canBeat,
  createDeck,
  evaluateHand,
  generateHints,
  sortCardsDesc,
  type Card,
  type CardRank,
} from '../src/index.js';

const FULL_DECK = createDeck();

/**
 * 便捷构造测试手牌：如 makeCards([3, 3, 3, 4]) 自动从一副 54 张真牌中抽取不重复实体卡
 */
function makeCards(ranks: CardRank[]): Card[] {
  const used = new Set<string>();
  const picked: Card[] = [];
  for (const r of ranks) {
    const found = FULL_DECK.find((c) => c.rank === r && !used.has(c.id));
    if (!found) {
      throw new Error(`Cannot pick another card of rank ${r} from single deck`);
    }
    used.add(found.id);
    picked.push(found);
  }
  return picked;
}

describe('Dou Dizhu Shared Card & Rule Engine', () => {
  it('creates a valid 54-card deck and sorts high-to-low accurately', () => {
    expect(FULL_DECK).toHaveLength(54);
    const sorted = sortCardsDesc(makeCards([3, 15, 17, 14, 16]));
    expect(sorted.map((c) => c.rank)).toEqual([17, 16, 15, 14, 3]);
  });

  it('evaluates basic hands: single, pair, rocket, trio, bomb, trio+1, trio+pair', () => {
    expect(evaluateHand(makeCards([7]))?.type).toBe('SINGLE');
    expect(evaluateHand(makeCards([9, 9]))?.type).toBe('PAIR');
    expect(evaluateHand(makeCards([16, 17]))?.type).toBe('ROCKET');
    expect(evaluateHand(makeCards([10, 10, 10]))?.type).toBe('TRIO');
    expect(evaluateHand(makeCards([11, 11, 11, 11]))?.type).toBe('BOMB');
    expect(evaluateHand(makeCards([8, 8, 8, 3]))).toMatchObject({
      type: 'TRIO_SINGLE',
      mainRank: 8,
    });
    expect(evaluateHand(makeCards([8, 8, 8, 5, 5]))).toMatchObject({
      type: 'TRIO_PAIR',
      mainRank: 8,
    });
    // 三张不可把大小王当作一对带出
    expect(evaluateHand(makeCards([8, 8, 8, 16, 17]))).toBeNull();
  });

  it('enforces 2 and Jokers exclusion from straights, consecutive pairs, and airplanes', () => {
    expect(evaluateHand(makeCards([10, 11, 12, 13, 14]))).toMatchObject({
      type: 'STRAIGHT',
      mainRank: 14,
      sequenceLength: 5,
    });
    // J-Q-K-A-2 非法
    expect(evaluateHand(makeCards([11, 12, 13, 14, 15]))).toBeNull();

    // 连对 Q-K-A 合法，K-A-2 非法
    expect(evaluateHand(makeCards([12, 12, 13, 13, 14, 14]))).toMatchObject({
      type: 'CONSECUTIVE_PAIRS',
      mainRank: 14,
      sequenceLength: 3,
    });
    expect(evaluateHand(makeCards([13, 13, 14, 14, 15, 15]))).toBeNull();

    // 飞机 AAA-222 非法
    expect(evaluateHand(makeCards([14, 14, 14, 15, 15, 15]))).toBeNull();
  });

  it('handles airplane wings, quad-with-two, and disambiguation edge cases', () => {
    // 普通飞机带单 / 带对
    expect(evaluateHand(makeCards([5, 5, 5, 6, 6, 6, 3, 9]))).toMatchObject({
      type: 'AIRPLANE_SINGLES',
      mainRank: 6,
      sequenceLength: 2,
    });
    expect(
      evaluateHand(makeCards([7, 7, 7, 8, 8, 8, 3, 3, 10, 10]))
    ).toMatchObject({
      type: 'AIRPLANE_PAIRS',
      mainRank: 8,
      sequenceLength: 2,
    });

    // 33344445 应识别为飞机带单 (333+444 带 4, 5)
    expect(evaluateHand(makeCards([3, 3, 3, 4, 4, 4, 4, 5]))).toMatchObject({
      type: 'AIRPLANE_SINGLES',
      mainRank: 4,
      sequenceLength: 2,
    });

    // 33334444 连续双炸（8张）优先识别为飞机带单
    expect(evaluateHand(makeCards([3, 3, 3, 3, 4, 4, 4, 4]))).toMatchObject({
      type: 'AIRPLANE_SINGLES',
      mainRank: 4,
    });

    // 非连续双炸 33337777 识别为 7777 四带两对 (33+33)
    expect(evaluateHand(makeCards([3, 3, 3, 3, 7, 7, 7, 7]))).toMatchObject({
      type: 'FOUR_TWO_PAIRS',
      mainRank: 7,
    });

    // 四带二单（带两单或带一对均为 6 张四带二单）
    expect(evaluateHand(makeCards([9, 9, 9, 9, 3, 5]))?.type).toBe(
      'FOUR_TWO_SINGLES'
    );
    expect(evaluateHand(makeCards([9, 9, 9, 9, 4, 4]))?.type).toBe(
      'FOUR_TWO_SINGLES'
    );
    expect(evaluateHand(makeCards([9, 9, 9, 9, 4, 4, 6, 6]))?.type).toBe(
      'FOUR_TWO_PAIRS'
    );
    // 四带两对不能混带单牌
    expect(evaluateHand(makeCards([9, 9, 9, 9, 4, 4, 6, 7]))).toBeNull();
  });

  it('compares hands properly: bombs beat four-with-two, rocket beats bombs', () => {
    const fourTwo = evaluateHand(makeCards([14, 14, 14, 14, 3, 4]))!;
    const lowBomb = evaluateHand(makeCards([3, 3, 3, 3]))!;
    const highBomb = evaluateHand(makeCards([15, 15, 15, 15]))!;
    const rocket = evaluateHand(makeCards([16, 17]))!;

    expect(canBeat(lowBomb, fourTwo)).toBe(true);
    expect(canBeat(fourTwo, lowBomb)).toBe(false);
    expect(canBeat(highBomb, lowBomb)).toBe(true);
    expect(canBeat(rocket, highBomb)).toBe(true);
    expect(canBeat(highBomb, rocket)).toBe(false);
  });

  it('generates ordered beating hints preferring pure matches before bombs and rocket', () => {
    const hand = makeCards([4, 6, 6, 8, 9, 9, 9, 9, 16, 17]);
    const targetPair = evaluateHand(makeCards([5, 5]))!;
    const hints = generateHints(hand, targetPair);

    expect(hints).toHaveLength(3);
    // 第一候选：对6；第二候选：炸弹9；第三候选：王炸
    expect(evaluateHand(hints[0]!)).toMatchObject({ type: 'PAIR', mainRank: 6 });
    expect(evaluateHand(hints[1]!)).toMatchObject({ type: 'BOMB', mainRank: 9 });
    expect(evaluateHand(hints[2]!)).toMatchObject({ type: 'ROCKET' });
  });
});
