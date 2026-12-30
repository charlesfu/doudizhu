import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { BidMode, PublicRoomSummary } from '@doudizhu/shared';
import {
  GameRoom,
  type GameRoomCallbacks,
  type RoomTimerConfig,
} from './GameRoom.js';

function createPasswordVerifier(rawPassword: string): (input?: string) => boolean {
  const salt = randomBytes(16).toString('hex');
  const expected = scryptSync(rawPassword, salt, 32);
  return (input?: string): boolean => {
    if (typeof input !== 'string' || input.length === 0) return false;
    const candidate = scryptSync(input, salt, 32);
    return timingSafeEqual(expected, candidate);
  };
}

export class RoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly playerRoomMap = new Map<string, string>();
  private readonly callbacks: GameRoomCallbacks;
  private readonly timerOverrides?: Partial<RoomTimerConfig>;

  constructor(
    callbacks: GameRoomCallbacks,
    timerOverrides?: Partial<RoomTimerConfig>
  ) {
    this.callbacks = callbacks;
    this.timerOverrides = timerOverrides;
  }

  private generateUniqueRoomId(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      // 生成 100000 ~ 999999 之间的 6 位房间号
      const num = Math.floor(100_000 + Math.random() * 900_000);
      const id = String(num);
      if (!this.rooms.has(id)) {
        return id;
      }
    }
    throw new Error('当前房间数量已达上限，无法分配新房间号');
  }

  public createRoom(params: {
    hostToken: string;
    hostNickname: string;
    roomName: string;
    password?: string;
    bidMode: BidMode;
  }): { ok: true; room: GameRoom } | { ok: false; error: string } {
    // 若该玩家仍在旧房间中，先安全退出旧房间
    this.leaveCurrentRoom(params.hostToken);

    const trimmedPassword = params.password?.trim() ?? '';
    if (trimmedPassword.length > 16) {
      return { ok: false, error: '房间密码长度不能超过 16 位' };
    }

    const hasPassword = trimmedPassword.length > 0;
    const roomId = this.generateUniqueRoomId();
    const cleanName =
      params.roomName.trim().slice(0, 24) || `${params.hostNickname}的牌桌`;

    const room = new GameRoom({
      roomId,
      roomName: cleanName,
      hasPassword,
      passwordVerifier: hasPassword ? createPasswordVerifier(trimmedPassword) : null,
      bidMode: params.bidMode,
      callbacks: this.callbacks,
      timers: this.timerOverrides,
    });

    const joinRes = room.joinOrReconnectPlayer(
      params.hostToken,
      params.hostNickname
    );
    if (!joinRes.ok) {
      return { ok: false, error: joinRes.error };
    }

    this.rooms.set(roomId, room);
    this.playerRoomMap.set(params.hostToken, roomId);
    this.callbacks.onLobbyChanged?.();
    return { ok: true, room };
  }

  public joinRoom(params: {
    playerToken: string;
    nickname: string;
    roomId: string;
    password?: string;
  }): { ok: true; room: GameRoom } | { ok: false; error: string; code: string } {
    const cleanRoomId = params.roomId.trim();
    const room = this.rooms.get(cleanRoomId);
    if (!room) {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        error: `房间号 ${cleanRoomId} 不存在或已解散`,
      };
    }

    // 若玩家本身就在该房间内，直接走重连免密恢复
    const existingSeat = room.findSeatByToken(params.playerToken);
    if (existingSeat === null && !room.verifyPassword(params.password?.trim())) {
      return {
        ok: false,
        code: 'WRONG_PASSWORD',
        error: room.hasPassword && !params.password?.trim()
          ? '该房间已加密，请输入房间密码'
          : '房间密码错误，请核对后重试',
      };
    }

    const prevRoomId = this.playerRoomMap.get(params.playerToken);
    if (prevRoomId && prevRoomId !== cleanRoomId) {
      this.leaveCurrentRoom(params.playerToken);
    }

    const joinRes = room.joinOrReconnectPlayer(
      params.playerToken,
      params.nickname
    );
    if (!joinRes.ok) {
      return { ok: false, code: 'JOIN_REJECTED', error: joinRes.error };
    }

    this.playerRoomMap.set(params.playerToken, room.roomId);
    return { ok: true, room };
  }

  public reconnectIfInRoom(
    playerToken: string,
    nickname: string
  ): GameRoom | null {
    const roomId = this.playerRoomMap.get(playerToken);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room) {
      this.playerRoomMap.delete(playerToken);
      return null;
    }
    const res = room.joinOrReconnectPlayer(playerToken, nickname);
    if (!res.ok) {
      this.playerRoomMap.delete(playerToken);
      return null;
    }
    return room;
  }

  public leaveCurrentRoom(playerToken: string): boolean {
    const roomId = this.playerRoomMap.get(playerToken);
    if (!roomId) return false;
    this.playerRoomMap.delete(playerToken);

    const room = this.rooms.get(roomId);
    if (!room) return false;

    const { left, roomShouldClose } = room.leaveRoom(playerToken);
    if (roomShouldClose) {
      room.destroy();
      this.rooms.delete(roomId);
      this.callbacks.onLobbyChanged?.();
    }
    return left;
  }

  public handlePlayerKickedMapping(playerToken: string): void {
    this.playerRoomMap.delete(playerToken);
  }

  public handleDisconnect(playerToken: string): void {
    const room = this.getRoomByPlayer(playerToken);
    if (room) {
      room.handleDisconnect(playerToken);
    }
  }

  public getRoomByPlayer(playerToken: string): GameRoom | null {
    const roomId = this.playerRoomMap.get(playerToken);
    if (!roomId) return null;
    return this.rooms.get(roomId) ?? null;
  }

  public getRoom(roomId: string): GameRoom | null {
    return this.rooms.get(roomId.trim()) ?? null;
  }

  /**
   * 仅返回无密码、等待中且未满员的公开房间（私密加密房绝不暴露在大厅列表）
   */
  public listPublicRooms(): PublicRoomSummary[] {
    const list: PublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.hasPassword) continue;
      if (room.phase !== 'WAITING') continue;
      if (room.getOccupiedCount() >= 3) continue;

      const { playerCount, botCount } = room.getHumanAndBotCounts();
      list.push({
        roomId: room.roomId,
        roomName: room.roomName,
        bidMode: room.bidMode,
        playerCount,
        botCount,
        hostNickname: room.getHostNickname(),
      });
    }
    return list;
  }

  /**
   * 定时清理长期无任何在线真人的废弃空房间
   */
  public cleanupStaleRooms(maxIdleMs = 15 * 60_000): void {
    const now = Date.now();
    for (const [roomId, room] of this.rooms.entries()) {
      if (
        room.getOnlineHumanCount() === 0 &&
        now - room.lastActivityMs > maxIdleMs
      ) {
        for (const h of room.getHumanTokens()) {
          this.playerRoomMap.delete(h.token);
        }
        room.destroy();
        this.rooms.delete(roomId);
      }
    }
  }
}
