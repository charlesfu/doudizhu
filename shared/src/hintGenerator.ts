import { MAX_SEQUENCE_RANK, sortCardsDesc } from './cards.js';
import { canBeat } from './handComparator.js';
import { evaluateHand } from './handEvaluator.js';
import type { Card, CardRank, EvaluatedHand } from './types.js';

function groupByRankAsc(hand: readonly Card[]): Map<CardRank, Card[]> {
  const map = new Map<CardRank, Card[]>();
  const sorted = sortCardsDesc(hand);
  const ranks = new Set<CardRank>();
  for (const c of sorted) {
    ranks.add(c.rank);
  }
  for (const r of [...ranks].sort((a, b) => a - b)) {
    map.set(
      r,
      sorted.filter((c) => c.rank === r)
    );
  }
  return map;
}

/**
 * 从剩余牌池中挑选 count 张单牌作为带牌（优先挑纯单张 -> 对子 -> 三张，避免拆炸弹和王炸）
 */
function pickSingleKickers(
  groups: Map<CardRank, Card[]>,
  excludedRanks: Set<CardRank>,
  count: number
): Card[] | null {
  const hasRocket =
    !excludedRanks.has(16) &&
    !excludedRanks.has(17) &&
    groups.has(16) &&
    groups.has(17);

  const buckets: Card[][] = [[], [], [], []];
  for (const [rank, cards] of groups.entries()) {
    if (excludedRanks.has(rank)) continue;
    if (hasRocket && (rank === 16 || rank === 17)) {
      // 把王炸拆单放在最后兜底桶
      buckets[3]!.push(...cards);
      continue;
    }
    if (cards.length === 1) {
      buckets[0]!.push(cards[0]!);
    } else if (cards.length === 2) {
      buckets[1]!.push(...cards);
    } else if (cards.length === 3) {
      buckets[2]!.push(...cards);
    } else if (cards.length === 4) {
      buckets[3]!.push(...cards);
    }
  }

  const flat = [...buckets[0]!, ...buckets[1]!, ...buckets[2]!, ...buckets[3]!];
  if (flat.length < count) return null;
  return flat.slice(0, count);
}

/**
 * 从剩余牌池中挑选 pairCount 对牌作为带牌（优先纯对子 -> 三张拆对 -> 炸弹拆对）
 */
function pickPairKickers(
  groups: Map<CardRank, Card[]>,
  excludedRanks: Set<CardRank>,
  pairCount: number
): Card[] | null {
  const pairCandidates: Card[][] = [];

  // 1. 纯对子
  for (const [rank, cards] of groups.entries()) {
    if (excludedRanks.has(rank)) continue;
    if (cards.length === 2) {
      pairCandidates.push(cards.slice(0, 2));
    }
  }
  // 2. 三张拆一对
  for (const [rank, cards] of groups.entries()) {
    if (excludedRanks.has(rank)) continue;
    if (cards.length === 3) {
      pairCandidates.push(cards.slice(0, 2));
    }
  }
  // 3. 炸弹拆对（可贡献两对）
  for (const [rank, cards] of groups.entries()) {
    if (excludedRanks.has(rank)) continue;
    if (cards.length === 4) {
      pairCandidates.push(cards.slice(0, 2));
      pairCandidates.push(cards.slice(2, 4));
    }
  }

  if (pairCandidates.length < pairCount) return null;
  const picked: Card[] = [];
  for (let i = 0; i < pairCount; i++) {
    picked.push(...pairCandidates[i]!);
  }
  return picked;
}

/**
 * 生成压制 target 的所有候选出牌（按“不拆大牌同牌型 -> 拆牌同牌型 -> 炸弹 -> 王炸”智能排序）
 * 当 target 为 null 时，生成首出推荐列表。
 */
export function generateHints(
  hand: readonly Card[],
  target: EvaluatedHand | null
): Card[][] {
  if (hand.length === 0) return [];

  const groups = groupByRankAsc(hand);
  const hasRocket = groups.has(16) && groups.has(17);

  // 若是自由首出
  if (!target) {
    return generateLeadHints(hand, groups, hasRocket);
  }

  if (target.type === 'ROCKET') {
    return [];
  }

  const results: Card[][] = [];

  if (target.type !== 'BOMB') {
    switch (target.type) {
      case 'SINGLE': {
        const tiers: Card[][] = [[], [], []];
        for (const [rank, cards] of groups.entries()) {
          if (rank <= target.mainRank) continue;
          if (cards.length === 4) continue; // 炸弹留到后面整出，不拆单提示
          if (hasRocket && (rank === 16 || rank === 17)) continue;
          const tierIdx = Math.min(cards.length - 1, 2);
          tiers[tierIdx]!.push(cards[0]!);
        }
        for (const tier of tiers) {
          for (const c of tier) {
            results.push([c]);
          }
        }
        // 若手上握有双王且需要单王管牌，作为同型末位候选补充（在炸弹前）
        if (hasRocket) {
          if (16 > target.mainRank) results.push([groups.get(16)![0]!]);
          if (17 > target.mainRank) results.push([groups.get(17)![0]!]);
        }
        break;
      }

      case 'PAIR': {
        const tiers: Card[][][] = [[], []];
        for (const [rank, cards] of groups.entries()) {
          if (rank <= target.mainRank) continue;
          if (cards.length === 2) {
            tiers[0]!.push(cards.slice(0, 2));
          } else if (cards.length === 3) {
            tiers[1]!.push(cards.slice(0, 2));
          }
        }
        results.push(...tiers[0]!, ...tiers[1]!);
        break;
      }

      case 'TRIO':
      case 'TRIO_SINGLE':
      case 'TRIO_PAIR': {
        const pureTrios: CardRank[] = [];
        for (const [rank, cards] of groups.entries()) {
          if (rank > target.mainRank && cards.length === 3) {
            pureTrios.push(rank);
          }
        }
        for (const rank of pureTrios) {
          const core = groups.get(rank)!.slice(0, 3);
          const excluded = new Set<CardRank>([rank]);
          if (target.type === 'TRIO') {
            results.push(core);
          } else if (target.type === 'TRIO_SINGLE') {
            const kickers = pickSingleKickers(groups, excluded, 1);
            if (kickers) results.push([...core, ...kickers]);
          } else {
            const kickers = pickPairKickers(groups, excluded, 1);
            if (kickers) results.push([...core, ...kickers]);
          }
        }
        break;
      }

      case 'STRAIGHT': {
        const len = target.sequenceLength;
        const minStart = (target.mainRank - len + 2) as CardRank;
        const maxStart = (MAX_SEQUENCE_RANK - len + 1) as CardRank;
        const candidatesWithPenalty: Array<{ cards: Card[]; penalty: number }> = [];

        for (let start = minStart; start <= maxStart; start++) {
          const seq: Card[] = [];
          let penalty = 0;
          let ok = true;
          for (let offset = 0; offset < len; offset++) {
            const r = (start + offset) as CardRank;
            const list = groups.get(r);
            if (!list || list.length === 0) {
              ok = false;
              break;
            }
            seq.push(list[0]!);
            if (list.length === 2) penalty += 1;
            else if (list.length === 3) penalty += 3;
            else if (list.length === 4) penalty += 10;
          }
          if (ok) {
            candidatesWithPenalty.push({ cards: seq, penalty });
          }
        }
        candidatesWithPenalty.sort((a, b) => a.penalty - b.penalty);
        for (const item of candidatesWithPenalty) {
          results.push(item.cards);
        }
        break;
      }

      case 'CONSECUTIVE_PAIRS': {
        const len = target.sequenceLength;
        const minStart = (target.mainRank - len + 2) as CardRank;
        const maxStart = (MAX_SEQUENCE_RANK - len + 1) as CardRank;
        const candidatesWithPenalty: Array<{ cards: Card[]; penalty: number }> = [];

        for (let start = minStart; start <= maxStart; start++) {
          const seq: Card[] = [];
          let penalty = 0;
          let ok = true;
          for (let offset = 0; offset < len; offset++) {
            const r = (start + offset) as CardRank;
            const list = groups.get(r);
            if (!list || list.length < 2) {
              ok = false;
              break;
            }
            seq.push(...list.slice(0, 2));
            if (list.length === 3) penalty += 2;
            else if (list.length === 4) penalty += 10;
          }
          if (ok) {
            candidatesWithPenalty.push({ cards: seq, penalty });
          }
        }
        candidatesWithPenalty.sort((a, b) => a.penalty - b.penalty);
        for (const item of candidatesWithPenalty) {
          results.push(item.cards);
        }
        break;
      }

      case 'AIRPLANE':
      case 'AIRPLANE_SINGLES':
      case 'AIRPLANE_PAIRS': {
        const len = target.sequenceLength;
        const minStart = (target.mainRank - len + 2) as CardRank;
        const maxStart = (MAX_SEQUENCE_RANK - len + 1) as CardRank;

        for (let start = minStart; start <= maxStart; start++) {
          const core: Card[] = [];
          const coreRanks = new Set<CardRank>();
          let ok = true;
          for (let offset = 0; offset < len; offset++) {
            const r = (start + offset) as CardRank;
            const list = groups.get(r);
            if (
              !list ||
              (target.type === 'AIRPLANE_PAIRS' ? list.length !== 3 : list.length < 3)
            ) {
              ok = false;
              break;
            }
            coreRanks.add(r);
            core.push(...list.slice(0, 3));
          }
          if (!ok) continue;

          if (target.type === 'AIRPLANE') {
            results.push(core);
          } else if (target.type === 'AIRPLANE_SINGLES') {
            const kickers = pickSingleKickers(groups, coreRanks, len);
            if (kickers) results.push([...core, ...kickers]);
          } else {
            const kickers = pickPairKickers(groups, coreRanks, len);
            if (kickers) results.push([...core, ...kickers]);
          }
        }
        break;
      }

      case 'FOUR_TWO_SINGLES':
      case 'FOUR_TWO_PAIRS': {
        for (const [rank, cards] of groups.entries()) {
          if (rank > target.mainRank && cards.length === 4) {
            const excluded = new Set<CardRank>([rank]);
            if (target.type === 'FOUR_TWO_SINGLES') {
              const kickers = pickSingleKickers(groups, excluded, 2);
              if (kickers) results.push([...cards, ...kickers]);
            } else {
              const kickers = pickPairKickers(groups, excluded, 2);
              if (kickers) results.push([...cards, ...kickers]);
            }
          }
        }
        break;
      }
    }
  }

  // 追加所有能压制的炸弹（从小到大）
  for (const [rank, cards] of groups.entries()) {
    if (cards.length === 4) {
      if (target.type !== 'BOMB' || rank > target.mainRank) {
        results.push(cards.slice(0, 4));
      }
    }
  }

  // 追加王炸
  if (hasRocket) {
    results.push([groups.get(17)![0]!, groups.get(16)![0]!]);
  }

  // 最终安全过滤：确保每一项经 evaluateHand 后均严格压过 target
  return results.filter((candidateCards) => {
    const evaluated = evaluateHand(candidateCards);
    return evaluated !== null && canBeat(evaluated, target);
  });
}

function generateLeadHints(
  hand: readonly Card[],
  groups: Map<CardRank, Card[]>,
  hasRocket: boolean
): Card[][] {
  const hints: Card[][] = [];

  // 若整手牌本身就是一手合法牌，优先推荐一把出完获胜！
  const allInOne = evaluateHand(hand);
  if (allInOne) {
    hints.push([...hand]);
    return hints;
  }

  // 1. 尝试寻找不拆炸弹的顺子 (>= 5)
  const singleableRanks = [...groups.entries()]
    .filter(([r, list]) => r <= MAX_SEQUENCE_RANK && list.length >= 1 && list.length < 4)
    .map(([r]) => r)
    .sort((a, b) => a - b);

  let seqStart = 0;
  while (seqStart < singleableRanks.length) {
    let seqEnd = seqStart;
    while (
      seqEnd + 1 < singleableRanks.length &&
      singleableRanks[seqEnd + 1] === singleableRanks[seqEnd]! + 1
    ) {
      seqEnd++;
    }
    const runLen = seqEnd - seqStart + 1;
    if (runLen >= 5) {
      const seqCards = singleableRanks
        .slice(seqStart, seqEnd + 1)
        .map((r) => groups.get(r)![0]!);
      hints.push(seqCards);
    }
    seqStart = seqEnd + 1;
  }

  // 2. 连对 (>= 3)
  const pairRanks = [...groups.entries()]
    .filter(([r, list]) => r <= MAX_SEQUENCE_RANK && list.length === 2)
    .map(([r]) => r)
    .sort((a, b) => a - b);
  let pStart = 0;
  while (pStart < pairRanks.length) {
    let pEnd = pStart;
    while (
      pEnd + 1 < pairRanks.length &&
      pairRanks[pEnd + 1] === pairRanks[pEnd]! + 1
    ) {
      pEnd++;
    }
    if (pEnd - pStart + 1 >= 3) {
      const cpCards: Card[] = [];
      for (const r of pairRanks.slice(pStart, pEnd + 1)) {
        cpCards.push(...groups.get(r)!.slice(0, 2));
      }
      hints.push(cpCards);
    }
    pStart = pEnd + 1;
  }

  // 3. 三带一 / 三带一对 / 三不带（从小到大）
  for (const [rank, cards] of groups.entries()) {
    if (cards.length === 3) {
      const excluded = new Set<CardRank>([rank]);
      const singleKicker = pickSingleKickers(groups, excluded, 1);
      const pairKicker = pickPairKickers(groups, excluded, 1);
      if (singleKicker && singleKicker[0]!.rank < 15) {
        hints.push([...cards, ...singleKicker]);
      } else if (pairKicker && pairKicker[0]!.rank < 15) {
        hints.push([...cards, ...pairKicker]);
      } else {
        hints.push([...cards]);
      }
    }
  }

  // 4. 纯单张与纯对子（从小到大）
  for (const [rank, cards] of groups.entries()) {
    if (hasRocket && (rank === 16 || rank === 17)) continue;
    if (cards.length === 1) {
      hints.push([cards[0]!]);
    } else if (cards.length === 2) {
      hints.push(cards.slice(0, 2));
    }
  }

  // 5. 炸弹与王炸兜底
  for (const [, cards] of groups.entries()) {
    if (cards.length === 4) {
      hints.push(cards.slice(0, 4));
    }
  }
  if (hasRocket) {
    hints.push([groups.get(17)![0]!, groups.get(16)![0]!]);
  }

  return hints;
}
