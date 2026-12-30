import { useCallback, useEffect, useMemo, useState } from 'react';
import type React from 'react';
import type { Card } from '@doudizhu/shared';

export function useSlideSelect(cards: readonly Card[]) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [dragRange, setDragRange] = useState<{
    start: number;
    current: number;
  } | null>(null);

  // 当手牌更新（发牌或打出牌后），自动剔除已不存在的卡牌 ID
  useEffect(() => {
    const validSet = new Set(cards.map((c) => c.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [cards]);

  const commitDrag = useCallback(
    (range: { start: number; current: number }) => {
      const min = Math.min(range.start, range.current);
      const max = Math.max(range.start, range.current);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (let i = min; i <= max; i++) {
          const card = cards[i];
          if (!card) continue;
          if (next.has(card.id)) {
            next.delete(card.id);
          } else {
            next.add(card.id);
          }
        }
        return next;
      });
    },
    [cards]
  );

  useEffect(() => {
    if (!dragRange) return;
    const handleGlobalUp = () => {
      commitDrag(dragRange);
      setDragRange(null);
    };
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('pointercancel', handleGlobalUp);
    return () => {
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('pointercancel', handleGlobalUp);
    };
  }, [dragRange, commitDrag]);

  const handleCardPointerDown = useCallback(
    (index: number, e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      setDragRange({ start: index, current: index });
    },
    []
  );

  const handleContainerPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragRange) return;
      const el = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-card-index]');
      if (!el) return;
      const idxAttr = el.getAttribute('data-card-index');
      if (idxAttr === null) return;
      const idx = Number(idxAttr);
      if (!Number.isNaN(idx) && idx !== dragRange.current) {
        setDragRange((prev) => (prev ? { ...prev, current: idx } : null));
      }
    },
    [dragRange]
  );

  const dragIndexSet = useMemo(() => {
    const set = new Set<number>();
    if (!dragRange) return set;
    const min = Math.min(dragRange.start, dragRange.current);
    const max = Math.max(dragRange.start, dragRange.current);
    for (let i = min; i <= max; i++) {
      set.add(i);
    }
    return set;
  }, [dragRange]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const selectSpecificCards = useCallback((targetCards: readonly Card[]) => {
    setSelectedIds(new Set(targetCards.map((c) => c.id)));
  }, []);

  const selectedCards = useMemo(
    () => cards.filter((c) => selectedIds.has(c.id)),
    [cards, selectedIds]
  );

  return {
    selectedIds,
    selectedCards,
    dragIndexSet,
    handleCardPointerDown,
    handleContainerPointerMove,
    clearSelection,
    selectSpecificCards,
  };
}
