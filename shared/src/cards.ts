import type { Card, CardRank, CardSuit } from './types.js';

export const MAX_SEQUENCE_RANK: CardRank = 14; // 'A'

const SUIT_ORDER: Record<CardSuit, number> = {
  joker: 5,
  spade: 4,
  heart: 3,
  club: 2,
  diamond: 1,
};

const SUIT_PREFIX: Record<Exclude<CardSuit, 'joker'>, string> = {
  spade: 'S',
  heart: 'H',
  club: 'C',
  diamond: 'D',
};

const RANK_LABELS: Record<CardRank, string> = {
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
  15: '2',
  16: '小王',
  17: '大王',
};

export function getRankLabel(rank: CardRank): string {
  return RANK_LABELS[rank];
}

export function createDeck(): Card[] {
  const suits: Array<Exclude<CardSuit, 'joker'>> = [
    'spade',
    'heart',
    'club',
    'diamond',
  ];
  const ranks: CardRank[] = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  const deck: Card[] = [];

  for (const rank of ranks) {
    for (const suit of suits) {
      deck.push({
        id: `${SUIT_PREFIX[suit]}${rank}`,
        rank,
        suit,
        label: RANK_LABELS[rank],
      });
    }
  }

  deck.push({
    id: 'BJ',
    rank: 16,
    suit: 'joker',
    label: '小王',
  });
  deck.push({
    id: 'RJ',
    rank: 17,
    suit: 'joker',
    label: '大王',
  });

  return deck;
}

export function shuffleCards(cards: readonly Card[], rng: () => number = Math.random): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * 斗地主标准手牌排序：从大到小（大王 > 小王 > 2 > A > K ... > 3），同点数按黑红梅方排序
 */
export function sortCardsDesc(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (b.rank !== a.rank) {
      return b.rank - a.rank;
    }
    return SUIT_ORDER[b.suit] - SUIT_ORDER[a.suit];
  });
}

export function sortCardsAsc(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (a.rank !== b.rank) {
      return a.rank - b.rank;
    }
    return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
  });
}
