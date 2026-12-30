import React from 'react';
import { Crown } from 'lucide-react';
import type { Card, CardSuit } from '@doudizhu/shared';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg';

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: CardSize;
  selected?: boolean;
  inDragRange?: boolean;
  isLandlordBadge?: boolean;
  className?: string;
}

const SUIT_SYMBOL: Record<Exclude<CardSuit, 'joker'>, string> = {
  spade: '♠',
  heart: '♥',
  club: '♣',
  diamond: '♦',
};

const SIZE_CLASSES: Record<CardSize, string> = {
  xs: 'w-8 h-11 rounded-md',
  sm: 'w-11 h-16 rounded-lg',
  md: 'w-14 h-[84px] rounded-lg',
  lg: 'w-[76px] h-[110px] rounded-xl',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'lg',
  selected = false,
  inDragRange = false,
  isLandlordBadge = false,
  className = '',
}) => {
  if (faceDown || !card) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} card-back-pattern relative shrink-0 border border-amber-300/50 shadow-card ${className}`}
      >
        <div className="absolute inset-1 rounded border border-amber-200/25" />
      </div>
    );
  }

  const isRed =
    card.suit === 'heart' || card.suit === 'diamond' || card.rank === 17;
  const colorClass = isRed ? 'text-red-600' : 'text-slate-900';
  const isJoker = card.suit === 'joker';
  const suitGlyph = card.suit !== 'joker' ? SUIT_SYMBOL[card.suit] : '';

  const isSmall = size === 'xs' || size === 'sm';

  return (
    <div
      className={`${SIZE_CLASSES[size]} relative shrink-0 select-none border transition-transform duration-150 ${
        selected
          ? '-translate-y-4 border-amber-400 bg-[#fffdf7] shadow-card-selected ring-2 ring-amber-400/80'
          : 'border-slate-300 bg-[#fffdf9] shadow-card'
      } ${inDragRange ? 'brightness-90 ring-2 ring-sky-400' : ''} ${className}`}
    >
      {/* 左上角高辨识度角标（保证扇形重叠时依然一眼看清） */}
      {isJoker ? (
        <div
          className={`flex flex-col items-center leading-none ${colorClass} ${
            size === 'xs'
              ? 'px-0.5 pt-0.5 text-[8px] font-black'
              : size === 'sm'
                ? 'w-4 pt-1 text-[9px] font-black'
                : 'w-5 pt-1.5 text-[10px] font-black'
          }`}
        >
          <span>J</span>
          <span>O</span>
          <span>K</span>
          {!isSmall && (
            <>
              <span>E</span>
              <span>R</span>
            </>
          )}
        </div>
      ) : (
        <div
          className={`flex flex-col items-center leading-none ${colorClass} ${
            size === 'xs'
              ? 'w-4 pt-0.5'
              : size === 'sm'
                ? 'w-5 pt-1'
                : size === 'md'
                  ? 'w-6 pt-1'
                  : 'w-7 pt-1.5'
          }`}
        >
          <span
            className={`font-black ${
              card.label === '10' ? 'tracking-tighter' : ''
            } ${
              size === 'xs'
                ? 'text-[10px]'
                : size === 'sm'
                  ? 'text-xs'
                  : size === 'md'
                    ? 'text-base'
                    : 'text-lg'
            }`}
          >
            {card.label}
          </span>
          <span
            className={
              size === 'xs'
                ? 'text-[9px]'
                : size === 'sm'
                  ? 'text-[11px]'
                  : size === 'md'
                    ? 'text-xs'
                    : 'text-sm'
            }
          >
            {suitGlyph}
          </span>
        </div>
      )}

      {/* 牌面中央大花色或大小王徽章 */}
      {!isSmall && (
        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center ${colorClass}`}
        >
          {isJoker ? (
            <div className="flex flex-col items-center pl-2 pt-2">
              <Crown
                className={`${
                  size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'
                } ${card.rank === 17 ? 'fill-red-600/20 text-red-600' : 'fill-slate-800/15 text-slate-800'}`}
              />
              <span
                className={`mt-0.5 font-black ${
                  size === 'lg' ? 'text-xs' : 'text-[10px]'
                }`}
              >
                {card.rank === 17 ? '大王' : '小王'}
              </span>
            </div>
          ) : (
            <span
              className={`pl-2 pt-3 opacity-85 ${
                size === 'lg' ? 'text-4xl' : 'text-2xl'
              }`}
            >
              {suitGlyph}
            </span>
          )}
        </div>
      )}

      {/* 小尺寸大小王中央简标 */}
      {isSmall && isJoker && (
        <div
          className={`pointer-events-none absolute bottom-1 right-1 font-black ${colorClass} ${
            size === 'xs' ? 'text-[8px]' : 'text-[10px]'
          }`}
        >
          {card.rank === 17 ? '大' : '小'}
        </div>
      )}

      {/* 地主专属角标 */}
      {isLandlordBadge && (
        <div className="pointer-events-none absolute right-0 top-0 rounded-bl-lg rounded-tr-[10px] bg-gradient-to-r from-amber-500 to-red-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow">
          地主
        </div>
      )}
    </div>
  );
};
