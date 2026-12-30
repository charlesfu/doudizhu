import React, { useState } from 'react';
import { Check, Copy, KeyRound, Link2, Lock, Unlock, X } from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';
import { getCachedRoomPassword } from '../hooks/useGameSocket';

interface InviteModalProps {
  roomId: string;
  roomName: string;
  hasPassword: boolean;
  onClose: () => void;
}

export const InviteModal: React.FC<InviteModalProps> = ({
  roomId,
  roomName,
  hasPassword,
  onClose,
}) => {
  const [copiedMode, setCopiedMode] = useState<'full' | 'code' | null>(null);
  const cachedPassword = getCachedRoomPassword(roomId);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
  const fullInviteText = hasPassword
    ? cachedPassword
      ? `【欢乐斗地主】快来「${roomName}」一起玩！\n房间号：${roomId}\n房间密码：${cachedPassword}\n直达链接：${inviteUrl}`
      : `【欢乐斗地主】快来「${roomName}」一起玩！\n房间号：${roomId}（加密房间，请输入房间密码进入）\n直达链接：${inviteUrl}`
    : `【欢乐斗地主】快来「${roomName}」一起玩！\n房间号：${roomId}（公开免密）\n直达链接：${inviteUrl}`;

  const handleCopy = async (mode: 'full' | 'code', content: string) => {
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 2200);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-amber-400/35 bg-gradient-to-b from-[#114828] to-[#082916] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-amber-400" />
            <h3 className="text-lg font-bold text-amber-100">邀请好友进房</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-emerald-200/70 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 rounded-xl border border-white/10 bg-black/30 p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-emerald-200/80">6 位房间号</span>
            <span className="font-mono text-2xl font-extrabold tracking-widest text-amber-300">
              {roomId}
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-white/10 pt-3">
            <span className="flex items-center gap-1.5 text-sm text-emerald-200/80">
              {hasPassword ? (
                <>
                  <Lock className="h-4 w-4 text-amber-400" />
                  房间密码
                </>
              ) : (
                <>
                  <Unlock className="h-4 w-4 text-emerald-400" />
                  进房权限
                </>
              )}
            </span>
            {hasPassword ? (
              cachedPassword ? (
                <span className="flex items-center gap-1.5 font-mono text-base font-bold text-amber-200">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  {cachedPassword}
                </span>
              ) : (
                <span className="text-xs text-amber-300/80">已设置密码保护</span>
              )
            ) : (
              <span className="text-xs font-medium text-emerald-300">
                公开免密，输入房间号即进
              </span>
            )}
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-emerald-200/75">
          把下方邀请信息发到微信 / QQ，好友打开页面输入房间号
          {hasPassword ? '与密码' : ''}即可入座开局：
        </p>

        <div className="mt-4 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => handleCopy('full', fullInviteText)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:from-amber-300 hover:to-amber-400 active:scale-[0.99]"
          >
            {copiedMode === 'full' ? (
              <>
                <Check className="h-4 w-4" />
                已复制完整邀请口令（含房间号{hasPassword && cachedPassword ? '+密码' : ''}）
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                一键复制房间号{hasPassword && cachedPassword ? ' + 密码' : ''}与链接
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCopy('code', roomId)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-emerald-100 transition hover:bg-white/10"
          >
            {copiedMode === 'code' ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                房间号 {roomId} 已复制
              </>
            ) : (
              <>仅复制房间号 ({roomId})</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
