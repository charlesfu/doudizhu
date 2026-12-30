import React, { useEffect, useRef, useState } from 'react';
import type { Card } from '@doudizhu/shared';
import { PlayingCard } from './PlayingCard';

interface HandAreaProps {
  cards: readonly Card[];
  isLandlord: boolean;
  selectedIds: Set<string>;
  dragIndexSet: Set<number>;
  onCardPointerDown: (index: number, e: React.PointerEvent) => void;
  onContainerPointerMove: (e: React.PointerEvent) => void;
}

export const HandArea: React.FC<HandAreaProps> = ({
  cards,
  isLandlord,
  selectedIds,
  dragIndexSet,
  onCardPointerDown,
  onContainerPointerMove,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(
    typeof window !== 'undefined' ? window.innerWidth : 900
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setContainerWidth(el.clientWidth);
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const isCompact = containerWidth < 620;
  const cardWidth = isCompact ? 56 : 76;
  const cardHeight = isCompact ? 84 : 110;
  const maxStep = isCompact ? 27 : 38;
  const minStep = isCompact ? 14 : 20;

  const count = cards.length;
  const available = Math.max(260, containerWidth - 20);
  const stepPx =
    count <= 1
      ? cardWidth
      : Math.max(
          minStep,
          Math.min(maxStep, Math.floor((available - cardWidth) / (count - 1)))
        );

  const totalRowWidth = count === 0 ? 0 : cardWidth + (count - 1) * stepPx;

  return (
    <div
      ref={containerRef}
      onPointerMove={onContainerPointerMove}
      className="hand-touch-zone relative flex w-full items-end justify-center pt-5"
      style={{ minHeight: `${cardHeight + 22}px` }}
    >
      {count === 0 ? (
        <div className="py-6 text-sm text-emerald-200/60">等待发牌...</div>
      ) : (
        <div
          className="relative"
          style={{
            width: `${totalRowWidth}px`,
            height: `${cardHeight}px`,
          }}
        >
          {cards.map((card, index) => {
            const isSelected = selectedIds.has(card.id);
            const inDrag = dragIndexSet.has(index);
            const showLandlordTag = isLandlord && index === count - 1;

            return (
              <div
                key={card.id}
                data-card-index={index}
                data-card-id={card.id}
                onPointerDown={(e) => onCardPointerDown(index, e)}
                className="absolute bottom-0 cursor-pointer"
                style={{
                  left: `${index * stepPx}px`,
                  zIndex: index + 1,
                }}
              >
                <PlayingCard
                  card={card}
                  size={isCompact ? 'md' : 'lg'}
                  selected={isSelected}
                  inDragRange={inDrag}
                  isLandlordBadge={showLandlordTag}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
