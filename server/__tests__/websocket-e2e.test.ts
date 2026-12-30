import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { AddressInfo } from 'node:net';
import type { ClientMessage, ServerMessage } from '@doudizhu/shared';
import { createGameServer } from '../src/index.js';

class TestWsClient {
  public readonly ws: WebSocket;
  public readonly messages: ServerMessage[] = [];
  private waiters: Array<{
    predicate: (m: ServerMessage) => boolean;
    resolve: (m: ServerMessage) => void;
  }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as ServerMessage;
      for (let i = 0; i < this.waiters.length; i++) {
        const w = this.waiters[i]!;
        if (w.predicate(msg)) {
          this.waiters.splice(i, 1);
          w.resolve(msg);
          return;
        }
      }
      this.messages.push(msg);
    });
  }

  public waitOpen(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
  }

  public send(msg: ClientMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  public waitFor<T extends ServerMessage['type']>(
    type: T,
    extraPredicate?: (msg: Extract<ServerMessage, { type: T }>) => boolean,
    timeoutMs = 3000
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const match = (m: ServerMessage): m is Extract<ServerMessage, { type: T }> =>
      m.type === type &&
      (!extraPredicate || extraPredicate(m as Extract<ServerMessage, { type: T }>));

    const queuedIdx = this.messages.findIndex(match);
    if (queuedIdx !== -1) {
      const [found] = this.messages.splice(queuedIdx, 1);
      return Promise.resolve(found as Extract<ServerMessage, { type: T }>);
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timeout waiting for message type ${type}`));
      }, timeoutMs);

      this.waiters.push({
        predicate: match,
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m as Extract<ServerMessage, { type: T }>);
        },
      });
    });
  }

  public close(): void {
    this.ws.close();
  }
}

describe('WebSocket Multiplayer End-to-End Flow', () => {
  let activeClose: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (activeClose) {
      await activeClose();
      activeClose = null;
    }
  });

  it('handles room creation with password, wrong-password rejection, join, AI bot fill, game start, and reconnect', async () => {
    const instance = createGameServer({
      timerOverrides: {
        enabled: true,
        botDelayMs: 30,
        autoPlayDelayMs: 50,
        bidTimeoutMs: 10_000,
        playTimeoutMs: 10_000,
        cannotBeatTimeoutMs: 10_000,
      },
    });
    activeClose = instance.close;

    await new Promise<void>((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => resolve());
    });
    const port = (instance.server.address() as AddressInfo).port;
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    // 1. 房主连接并建加密房
    const host = new TestWsClient(wsUrl);
    await host.waitOpen();
    host.send({
      type: 'AUTH',
      playerToken: 'host-uuid-0001',
      nickname: '房主小王',
    });
    await host.waitFor('AUTH_OK');

    host.send({
      type: 'CREATE_ROOM',
      roomName: '周末斗地主专场',
      password: '6688',
      bidMode: 'grab',
    });
    const hostCreatedMsg = await host.waitFor('ROOM_STATE');
    const roomId = hostCreatedMsg.state.roomId;
    expect(roomId).toMatch(/^\d{6}$/);
    expect(hostCreatedMsg.state.hasPassword).toBe(true);

    // 2. 好友连接，检查大厅看不到私密房，先输错密码被拒，再输对密码进房
    const friend = new TestWsClient(wsUrl);
    await friend.waitOpen();
    friend.send({
      type: 'AUTH',
      playerToken: 'friend-uuid-0002',
      nickname: '牌友小李',
    });
    await friend.waitFor('AUTH_OK');
    const pubRooms = await friend.waitFor('PUBLIC_ROOMS');
    expect(pubRooms.rooms.find((r) => r.roomId === roomId)).toBeUndefined();

    friend.send({ type: 'CHECK_ROOM', roomId });
    const checkRes = await friend.waitFor('ROOM_CHECK_RESULT');
    expect(checkRes.exists).toBe(true);
    expect(checkRes.hasPassword).toBe(true);

    friend.send({ type: 'JOIN_ROOM', roomId, password: 'wrong' });
    const errMsg = await friend.waitFor('ERROR');
    expect(errMsg.code).toBe('WRONG_PASSWORD');

    friend.send({ type: 'JOIN_ROOM', roomId, password: '6688' });
    const friendJoined = await friend.waitFor(
      'ROOM_STATE',
      (m) => m.state.seats[1].occupied
    );
    expect(friendJoined.state.mySeat).toBe(1);

    // 3. 房主添加 AI 补满第 3 座，好友准备，房主开局进入 BIDDING
    host.send({ type: 'ADD_BOT' });
    await host.waitFor('ROOM_STATE', (m) => m.state.seats[2].isBot);

    friend.send({ type: 'SET_READY', ready: true });
    await host.waitFor('ROOM_STATE', (m) => m.state.seats[1].ready);

    host.send({ type: 'START_GAME' });
    const biddingState = await friend.waitFor(
      'ROOM_STATE',
      (m) => m.state.phase === 'BIDDING'
    );
    expect(biddingState.state.myHand).toHaveLength(17);

    // 4. 模拟好友中途关闭浏览器标签页断线，随后用相同 playerToken 重连免密回到座位 1
    friend.close();
    await host.waitFor('ROOM_STATE', (m) => !m.state.seats[1].online);

    const friendReconnected = new TestWsClient(wsUrl);
    await friendReconnected.waitOpen();
    friendReconnected.send({
      type: 'AUTH',
      playerToken: 'friend-uuid-0002',
      nickname: '牌友小李',
    });
    const authReconnect = await friendReconnected.waitFor('AUTH_OK');
    expect(authReconnect.reconnectedRoomId).toBe(roomId);

    const restoredState = await friendReconnected.waitFor('ROOM_STATE');
    expect(restoredState.state.mySeat).toBe(1);
    expect(restoredState.state.myHand.length).toBeGreaterThanOrEqual(17);

    host.close();
    friendReconnected.close();
  });
});
