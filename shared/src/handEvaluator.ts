import { getRankLabel, MAX_SEQUENCE_RANK, sortCardsAsc, sortCardsDesc } from './cards.js';
import type { Card, CardRank, EvaluatedHand } from './types.js';

function groupByRank(cards: readonly Card[]): Map<CardRank, Card[]> {
  const groups = new Map<CardRank, Card[]>();
  for (const card of cards) {
    const list = groups.get(card.rank);
    if (list) {
      list.push(card);
    } else {
      groups.set(card.rank, [card]);
    }
  }
  for (const [rank, list] of groups.entries()) {
    groups.set(rank, sortCardsDesc(list));
  }
  return groups;
}

function isConsecutive(sortedRanksAsc: readonly CardRank[]): boolean {
  if (sortedRanksAsc.length === 0) return false;
  for (let i = 0; i < sortedRanksAsc.length; i++) {
    const rank = sortedRanksAsc[i]!;
    if (rank > MAX_SEQUENCE_RANK) return false;
    if (i > 0 && rank !== sortedRanksAsc[i - 1]! + 1) return false;
  }
  return true;
}

/**
 * 在所有满足 count >= 3 且 rank <= A(14) 的点数中，查找指定长度 k 的连续主序列（从最大 mainRank 向下匹配）
 */
function findAirplaneWindows(
  groups: Map<CardRank, Card[]>,
  k: number,
  requireExactTrio = false
): CardRank[][] {
  const eligibleRanks = [...groups.entries()]
    .filter(([rank, list]) =>
      rank <= MAX_SEQUENCE_RANK && (requireExactTrio ? list.length === 3 : list.length >= 3)
    )
    .map(([rank]) => rank)
    .sort((a, b) => a - b);

  if (eligibleRanks.length < k) return [];

  const windows: CardRank[][] = [];
  for (let startIdx = eligibleRanks.length - k; startIdx >= 0; startIdx--) {
    const slice = eligibleRanks.slice(startIdx, startIdx + k);
    if (isConsecutive(slice)) {
      windows.push(slice);
    }
  }
  return windows;
}

/**
 * 标准欢乐斗地主牌型识别引擎（全 12 类合法牌型）
 */
export function evaluateHand(inputCards: readonly Card[]): EvaluatedHand | null {
  const n = inputCards.length;
  if (n === 0) return null;

  const cards = sortCardsDesc(inputCards);
  const groups = groupByRank(cards);
  const distinctRanksAsc = [...groups.keys()].sort((a, b) => a - b);

  // 1. 单张
  if (n === 1) {
    const c = cards[0]!;
    return {
      type: 'SINGLE',
      mainRank: c.rank,
      sequenceLength: 1,
      cardCount: 1,
      cards,
      label: `单${c.label}`,
    };
  }

  // 2. 王炸 或 对子
  if (n === 2) {
    if (groups.has(16) && groups.has(17)) {
      return {
        type: 'ROCKET',
        mainRank: 17,
        sequenceLength: 1,
        cardCount: 2,
        cards,
        label: '王炸',
      };
    }
    if (distinctRanksAsc.length === 1) {
      const r = distinctRanksAsc[0]!;
      return {
        type: 'PAIR',
        mainRank: r,
        sequenceLength: 1,
        cardCount: 2,
        cards,
        label: `对${getRankLabel(r)}`,
      };
    }
    return null;
  }

  // 3. 三不带
  if (n === 3) {
    if (distinctRanksAsc.length === 1) {
      const r = distinctRanksAsc[0]!;
      return {
        type: 'TRIO',
        mainRank: r,
        sequenceLength: 1,
        cardCount: 3,
        cards,
        label: `三个${getRankLabel(r)}`,
      };
    }
    return null;
  }

  // 4. 炸弹 或 三带一
  if (n === 4) {
    if (distinctRanksAsc.length === 1) {
      const r = distinctRanksAsc[0]!;
      return {
        type: 'BOMB',
        mainRank: r,
        sequenceLength: 1,
        cardCount: 4,
        cards,
        label: `炸弹 (${getRankLabel(r)})`,
      };
    }
    for (const [rank, list] of groups.entries()) {
      if (list.length === 3) {
        const kicker = cards.filter((c) => c.rank !== rank);
        return {
          type: 'TRIO_SINGLE',
          mainRank: rank,
          sequenceLength: 1,
          cardCount: 4,
          cards: [...list, ...kicker],
          label: '三带一',
        };
      }
    }
    return null;
  }

  // 5. 三带一对 (n === 5)
  if (n === 5 && distinctRanksAsc.length === 2) {
    let trioRank: CardRank | null = null;
    let pairRank: CardRank | null = null;
    for (const [rank, list] of groups.entries()) {
      if (list.length === 3) trioRank = rank;
      if (list.length === 2) pairRank = rank;
    }
    if (trioRank !== null && pairRank !== null) {
      return {
        type: 'TRIO_PAIR',
        mainRank: trioRank,
        sequenceLength: 1,
        cardCount: 5,
        cards: [...groups.get(trioRank)!, ...groups.get(pairRank)!],
        label: '三带一对',
      };
    }
  }

  // 6. 顺子 (n >= 5 && n <= 12，所有点数各 1 张，连续且 <= A)
  if (
    n >= 5 &&
    n <= 12 &&
    distinctRanksAsc.length === n &&
    isConsecutive(distinctRanksAsc)
  ) {
    const ordered = sortCardsAsc(cards);
    const maxRank = distinctRanksAsc[distinctRanksAsc.length - 1]!;
    return {
      type: 'STRAIGHT',
      mainRank: maxRank,
      sequenceLength: n,
      cardCount: n,
      cards: ordered,
      label: '顺子',
    };
  }

  // 7. 连对 (n >= 6 且偶数，每点各 2 张，连续且 <= A)
  if (n >= 6 && n % 2 === 0) {
    const pairCount = n / 2;
    if (
      pairCount >= 3 &&
      distinctRanksAsc.length === pairCount &&
      distinctRanksAsc.every((r) => groups.get(r)!.length === 2) &&
      isConsecutive(distinctRanksAsc)
    ) {
      const ordered: Card[] = [];
      for (const r of distinctRanksAsc) {
        ordered.push(...groups.get(r)!);
      }
      return {
        type: 'CONSECUTIVE_PAIRS',
        mainRank: distinctRanksAsc[distinctRanksAsc.length - 1]!,
        sequenceLength: pairCount,
        cardCount: n,
        cards: ordered,
        label: '连对',
      };
    }
  }

  // 8. 飞机不带 (n >= 6 且 3 的倍数，每点各 3 张，连续且 <= A)
  if (n >= 6 && n % 3 === 0) {
    const trioCount = n / 3;
    if (
      trioCount >= 2 &&
      distinctRanksAsc.length === trioCount &&
      distinctRanksAsc.every((r) => groups.get(r)!.length === 3) &&
      isConsecutive(distinctRanksAsc)
    ) {
      const ordered: Card[] = [];
      for (const r of distinctRanksAsc) {
        ordered.push(...groups.get(r)!);
      }
      return {
        type: 'AIRPLANE',
        mainRank: distinctRanksAsc[distinctRanksAsc.length - 1]!,
        sequenceLength: trioCount,
        cardCount: n,
        cards: ordered,
        label: '飞机',
      };
    }
  }

  // 9. 飞机带单翅膀 (n >= 8 且 4 的倍数)
  if (n >= 8 && n % 4 === 0) {
    const k = n / 4;
    const windows = findAirplaneWindows(groups, k, false);
    if (windows.length > 0) {
      const coreRanks = windows[0]!;
      const coreSet = new Set(coreRanks);
      const coreCards: Card[] = [];
      const kickerCards: Card[] = [];

      for (const r of coreRanks) {
        const list = groups.get(r)!;
        coreCards.push(...list.slice(0, 3));
        if (list.length > 3) {
          kickerCards.push(...list.slice(3));
        }
      }
      for (const r of distinctRanksAsc) {
        if (!coreSet.has(r)) {
          kickerCards.push(...groups.get(r)!);
        }
      }

      if (kickerCards.length === k) {
        return {
          type: 'AIRPLANE_SINGLES',
          mainRank: coreRanks[coreRanks.length - 1]!,
          sequenceLength: k,
          cardCount: n,
          cards: [...coreCards, ...sortCardsAsc(kickerCards)],
          label: '飞机带翅膀',
        };
      }
    }
  }

  // 10. 飞机带对翅膀 (n >= 10 且 5 的倍数)
  if (n >= 10 && n % 5 === 0) {
    const k = n / 5;
    const windows = findAirplaneWindows(groups, k, true);
    for (const coreRanks of windows) {
      const coreSet = new Set(coreRanks);
      let validPairs = true;
      let pairTotal = 0;
      const kickerCards: Card[] = [];

      for (const r of distinctRanksAsc) {
        if (!coreSet.has(r)) {
          const list = groups.get(r)!;
          if (list.length % 2 !== 0) {
            validPairs = false;
            break;
          }
          pairTotal += list.length / 2;
          kickerCards.push(...list);
        }
      }

      if (validPairs && pairTotal === k) {
        const coreCards: Card[] = [];
        for (const r of coreRanks) {
          coreCards.push(...groups.get(r)!);
        }
        return {
          type: 'AIRPLANE_PAIRS',
          mainRank: coreRanks[coreRanks.length - 1]!,
          sequenceLength: k,
          cardCount: n,
          cards: [...coreCards, ...kickerCards],
          label: '飞机带翅膀',
        };
      }
    }
  }

  // 11. 四带二单 (n === 6)
  if (n === 6) {
    const quadRanks = distinctRanksAsc
      .filter((r) => groups.get(r)!.length === 4)
      .sort((a, b) => b - a);
    if (quadRanks.length === 1) {
      const qRank = quadRanks[0]!;
      const kickers = sortCardsAsc(cards.filter((c) => c.rank !== qRank));
      return {
        type: 'FOUR_TWO_SINGLES',
        mainRank: qRank,
        sequenceLength: 1,
        cardCount: 6,
        cards: [...groups.get(qRank)!, ...kickers],
        label: '四带二',
      };
    }
  }

  // 12. 四带两对 (n === 8)
  if (n === 8) {
    const quadRanks = distinctRanksAsc
      .filter((r) => groups.get(r)!.length === 4)
      .sort((a, b) => b - a);

    for (const qRank of quadRanks) {
      let validPairs = true;
      let pairTotal = 0;
      const kickers: Card[] = [];
      for (const r of distinctRanksAsc) {
        if (r === qRank) continue;
        const list = groups.get(r)!;
        if (list.length % 2 !== 0) {
          validPairs = false;
          break;
        }
        pairTotal += list.length / 2;
        kickers.push(...list);
      }
      if (validPairs && pairTotal === 2) {
        return {
          type: 'FOUR_TWO_PAIRS',
          mainRank: qRank,
          sequenceLength: 1,
          cardCount: 8,
          cards: [...groups.get(qRank)!, ...kickers],
          label: '四带两对',
        };
      }
    }
  }

  return null;
}
