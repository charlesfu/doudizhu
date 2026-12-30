import React, { useEffect, useState } from 'react';
import {
  Dices,
  DoorOpen,
  KeyRound,
  Lock,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { BidMode, PublicRoomSummary } from '@doudizhu/shared';
import type { RoomCheckInfo } from '../hooks/useGameSocket';
import { randomFunNickname } from '../utils/clipboard';

interface LobbyViewProps {
  nickname: string;
  connected: boolean;
  publicRooms: PublicRoomSummary[];
  roomCheckInfo: RoomCheckInfo | null;
  errorMessage: string | null;
  initialRoomIdFromUrl?: string | null;
  onUpdateNickname: (nick: string) => void;
  onRefreshRooms: () => void;
  onCheckRoom: (roomId: string) => void;
  onCreateRoom: (params: {
    roomName: string;
    password?: string;
    bidMode: BidMode;
  }) => void;
  onJoinRoom: (params: { roomId: string; password?: string }) => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  nickname,
  connected,
  publicRooms,
  roomCheckInfo,
  errorMessage,
  initialRoomIdFromUrl,
  onUpdateNickname,
  onRefreshRooms,
  onCheckRoom,
  onCreateRoom,
  onJoinRoom,
}) => {
  const [nickInput, setNickInput] = useState(nickname);
  const [editingNick, setEditingNick] = useState(false);

  // 建房表单状态
  const [roomName, setRoomName] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [bidMode, setBidMode] = useState<BidMode>('grab');

  // 进房表单状态
  const [joinRoomId, setJoinRoomId] = useState(initialRoomIdFromUrl ?? '');
  const [joinPassword, setJoinPassword] = useState('');

  useEffect(() => {
    setNickInput(nickname);
  }, [nickname]);

  useEffect(() => {
    if (initialRoomIdFromUrl && /^\d{6}$/.test(initialRoomIdFromUrl)) {
      setJoinRoomId(initialRoomIdFromUrl);
      onCheckRoom(initialRoomIdFromUrl);
    }
  }, [initialRoomIdFromUrl, onCheckRoom]);

  const handleRoomIdChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    setJoinRoomId(digits);
    if (digits.length === 6) {
      onCheckRoom(digits);
    }
  };

  const handleSaveNickname = (e: React.FormEvent) => {
    e.preventDefault();
    if (nickInput.trim()) {
      onUpdateNickname(nickInput.trim());
      setEditingNick(false);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom({
      roomName: roomName.trim() || `${nickname}的牌桌`,
      password: createPassword.trim() || undefined,
      bidMode,
    });
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinRoomId.trim().length !== 6) return;
    onJoinRoom({
      roomId: joinRoomId.trim(),
      password: joinPassword.trim() || undefined,
    });
  };

  const matchedCheck =
    roomCheckInfo && roomCheckInfo.roomId === joinRoomId ? roomCheckInfo : null;

  return (
    <div className="felt-table-bg felt-rim-border min-h-screen w-full px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-5xl">
        {/* 顶部品牌栏与个人昵称设置 */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-400/25 bg-black/35 px-5 py-4 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-600 text-2xl font-black text-slate-950 shadow-lg">
              斗
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-wide text-amber-100 sm:text-2xl">
                欢乐好友斗地主
              </h1>
              <p className="text-xs text-emerald-200/75">
                私密建房 · 房间号与密码联机 · 支持 AI 补位
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {editingNick ? (
              <form onSubmit={handleSaveNickname} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={16}
                  value={nickInput}
                  onChange={(e) => setNickInput(e.target.value)}
                  className="w-36 rounded-lg border border-amber-400/50 bg-black/50 px-3 py-1.5 text-sm text-white outline-none focus:border-amber-300"
                  placeholder="输入你的昵称"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setNickInput(randomFunNickname())}
                  title="随机昵称"
                  className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-amber-300 hover:bg-white/20"
                >
                  <Dices className="h-4 w-4" />
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  保存
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-1.5">
                <span className="text-xs text-emerald-200/70">当前昵称：</span>
                <span className="text-sm font-bold text-amber-200">{nickname}</span>
                <button
                  type="button"
                  onClick={() => setEditingNick(true)}
                  className="ml-1 text-xs text-amber-400 underline-offset-2 hover:underline"
                >
                  修改
                </button>
              </div>
            )}

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                connected
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
                  : 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/30'
              }`}
            >
              {connected ? (
                <>
                  <Wifi className="h-3.5 w-3.5" /> 在线
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" /> 连接中...
                </>
              )}
            </span>
          </div>
        </header>

        {errorMessage && (
          <div className="mb-5 rounded-xl border border-rose-400/40 bg-rose-950/80 px-4 py-3 text-sm font-medium text-rose-100 shadow-lg">
            {errorMessage}
          </div>
        )}

        {/* 核心双卡片：创建房间 & 房间号+密码进入 */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* 左卡：创建房间 */}
          <form
            onSubmit={handleCreateSubmit}
            className="flex flex-col justify-between rounded-2xl border border-amber-400/30 bg-black/35 p-6 shadow-xl backdrop-blur-sm"
          >
            <div>
              <div className="mb-4 flex items-center gap-2.5">
                <PlusCircle className="h-6 w-6 text-amber-400" />
                <h2 className="text-lg font-bold text-amber-100">创建好友房间</h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-emerald-200/85">
                    房间名称（选填）
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder={`${nickname}的牌桌`}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-emerald-200/35 outline-none transition focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-emerald-200/85">
                    <span className="flex items-center gap-1">
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                      房间密码（选填，设密码即为私密房）
                    </span>
                    <span className="text-[11px] text-amber-300/80">
                      {createPassword.trim() ? '私密加密房 · 大厅隐藏' : '留空 · 公开大厅可见'}
                    </span>
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="例如：8866（留空则无需密码）"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-emerald-200/35 outline-none transition focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-emerald-200/85">
                    叫地主与计分模式
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setBidMode('grab')}
                      className={`rounded-xl border px-3 py-2.5 text-left transition ${
                        bidMode === 'grab'
                          ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                          : 'border-white/10 bg-white/5 text-emerald-200/75 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-1 text-sm font-bold">
                        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                        欢乐抢地主
                      </div>
                      <div className="mt-0.5 text-[11px] opacity-80">
                        叫/抢翻倍 · 刺激过瘾
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBidMode('score')}
                      className={`rounded-xl border px-3 py-2.5 text-left transition ${
                        bidMode === 'score'
                          ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                          : 'border-white/10 bg-white/5 text-emerald-200/75 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-sm font-bold">经典叫分制</div>
                      <div className="mt-0.5 text-[11px] opacity-80">
                        1 / 2 / 3 分稳健博弈
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={!connected}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3 text-base font-extrabold text-slate-950 shadow-lg transition hover:from-amber-300 hover:to-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PlusCircle className="h-5 w-5" />
              立即创建房间
            </button>
          </form>

          {/* 右卡：通过房间号和密码进入 */}
          <form
            onSubmit={handleJoinSubmit}
            className="flex flex-col justify-between rounded-2xl border border-emerald-400/30 bg-black/35 p-6 shadow-xl backdrop-blur-sm"
          >
            <div>
              <div className="mb-4 flex items-center gap-2.5">
                <DoorOpen className="h-6 w-6 text-emerald-400" />
                <h2 className="text-lg font-bold text-amber-100">
                  凭房间号与密码进房
                </h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-emerald-200/85">
                    6 位数字房间号
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={joinRoomId}
                    onChange={(e) => handleRoomIdChange(e.target.value)}
                    placeholder="输入 6 位房间号，如 482910"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 font-mono text-lg font-bold tracking-widest text-amber-300 placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-emerald-200/35 outline-none transition focus:border-emerald-400"
                  />

                  {matchedCheck && (
                    <div className="mt-2 text-xs">
                      {!matchedCheck.exists ? (
                        <span className="text-rose-300">
                          未找到房间 {matchedCheck.roomId}，请确认房间号是否正确
                        </span>
                      ) : matchedCheck.isFull ? (
                        <span className="text-amber-300">
                          「{matchedCheck.roomName}」当前座位已满（3/3）
                        </span>
                      ) : (
                        <span className="text-emerald-300">
                          找到房间「{matchedCheck.roomName}」·{' '}
                          {matchedCheck.hasPassword
                            ? '已加密，请在下方输入密码'
                            : '公开房间，无需密码即可进入'}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1 text-xs font-medium text-emerald-200/85">
                    <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                    房间密码（公开免密房可留空）
                  </label>
                  <input
                    type="password"
                    maxLength={16}
                    value={joinPassword}
                    onChange={(e) => setJoinPassword(e.target.value)}
                    placeholder={
                      matchedCheck?.exists && !matchedCheck.hasPassword
                        ? '该房间无需密码，直接点击下方进入'
                        : '输入好友告知的房间密码'
                    }
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-emerald-200/35 outline-none transition focus:border-emerald-400"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={!connected || joinRoomId.length !== 6}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-5 py-3 text-base font-extrabold text-slate-950 shadow-lg transition hover:from-emerald-300 hover:to-teal-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <DoorOpen className="h-5 w-5" />
              进入房间
            </button>
          </form>
        </div>

        {/* 底部公开等待大厅列表（仅展示未加密的等待房间） */}
        <section className="mt-6 rounded-2xl border border-white/10 bg-black/30 p-5 backdrop-blur-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-400" />
              <h3 className="text-base font-bold text-amber-100">
                公开等待大厅
              </h3>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-emerald-200">
                {publicRooms.length}
              </span>
            </div>
            <button
              type="button"
              onClick={onRefreshRooms}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-emerald-100 transition hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新列表
            </button>
          </div>

          {publicRooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-sm text-emerald-200/60">
              当前暂无公开等待房间（加密私密房不会在此展示，请在上方输入房间号与密码直接进入）
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {publicRooms.map((room) => (
                <div
                  key={room.roomId}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3.5 transition hover:border-amber-400/40 hover:bg-white/10"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate text-sm font-bold text-amber-100">
                      {room.roomName}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-emerald-200/75">
                      <span className="font-mono text-amber-300">
                        #{room.roomId}
                      </span>
                      <span>·</span>
                      <span>
                        {room.bidMode === 'grab' ? '欢乐抢地主' : '经典叫分'}
                      </span>
                      <span>·</span>
                      <span>{room.playerCount + room.botCount}/3 人</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinRoom({ roomId: room.roomId })}
                    className="shrink-0 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                  >
                    入座
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
