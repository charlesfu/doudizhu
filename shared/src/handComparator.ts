import type { EvaluatedHand } from './types.js';

/**
 * 判断 candidate 是否能合法压过 target（target 为 null 时任意合法牌型均可出）
 */
export function canBeat(
  candidate: EvaluatedHand,
  target: EvaluatedHand | null
): boolean {
  if (!target) {
    return true;
  }

  if (candidate.type === 'ROCKET') {
    return true;
  }
  if (target.type === 'ROCKET') {
    return false;
  }

  if (candidate.type === 'BOMB') {
    if (target.type === 'BOMB') {
      return candidate.mainRank > target.mainRank;
    }
    return true;
  }

  if (target.type === 'BOMB') {
    return false;
  }

  return (
    candidate.type === target.type &&
    candidate.cardCount === target.cardCount &&
    candidate.sequenceLength === target.sequenceLength &&
    candidate.mainRank > target.mainRank
  );
}
