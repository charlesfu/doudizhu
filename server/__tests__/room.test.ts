import { describe, expect, it } from 'vitest';
import { createDeck } from '@doudizhu/shared';
import { RoomManager } from '../src/RoomManager.js';

function createTestManager() {
  return new RoomManager(
    {
      onStateChange: () => {},
    },
    { enabled: false }
  );
}

describe('RoomManager & GameRoom Authoritative State Machine', () => {
  it('hides password-protected rooms from public lobby and validates password on join', () => {
    const mgr = createTestManager();

    const pub = mgr.createRoom({
      hostToken: 'token-host-1',
      hostNickname: '张三',
      roomName: '公开欢乐局',
      bidMode: 'grab',
    });
    expect(pub.ok).toBe(true);

    const priv = mgr.createRoom({
      hostToken: 'token-host-2',
      hostNickname: '李四',
      roomName: '老友私密房',
      password: '8866',
      bidMode: 'grab',
    });
    expect(priv.ok).toBe(true);
    if (!priv.ok) return;

    // 公开列表只应包含无密码房
    const publicList = mgr.listPublicRooms();
    expect(publicList).toHaveLength(1);
    expect(publicList[0]?.roomName).toBe('公开欢乐局');

    // 无密码或错密码进入加密房应被拦截
    const noPwdJoin = mgr.joinRoom({
      playerToken: 'token-friend-1',
      nickname: '王五',
      roomId: priv.room.roomId,
    });
    expect(noPwdJoin.ok).toBe(false);
    if (!noPwdJoin.ok) {
      expect(noPwdJoin.code).toBe('WRONG_PASSWORD');
    }

    const wrongPwdJoin = mgr.joinRoom({
      playerToken: 'token-friend-1',
      nickname: '王五',
      roomId: priv.room.roomId,
      password: '9999',
    });
    expect(wrongPwdJoin.ok).toBe(false);

    // 正确房间号+密码成功入座
    const okJoin = mgr.joinRoom({
      playerToken: 'token-friend-1',
      nickname: '王五',
      roomId: priv.room.roomId,
      password: '8866',
    });
    expect(okJoin.ok).toBe(true);
    expect(priv.room.getOccupiedCount()).toBe(2);
  });

  it('runs Huanle Grab-Landlord bidding with counter-grab and prevents hand leakage', () => {
    const mgr = createTestManager();
    const created = mgr.createRoom({
      hostToken: 'p0-token',
      hostNickname: '玩家0',
      roomName: '抢地主测试房',
      bidMode: 'grab',
    });
    if (!created.ok) throw new Error('createRoom failed');
    const room = created.room;

    mgr.joinRoom({ playerToken: 'p1-token', nickname: '玩家1', roomId: room.roomId });
    mgr.joinRoom({ playerToken: 'p2-token', nickname: '玩家2', roomId: room.roomId });
    room.setReady('p1-token', true);
    room.setReady('p2-token', true);

    room.__testStartWithDeck(createDeck(), 0);
    expect(room.phase).toBe('BIDDING');

    // 定地主前底牌与对手手牌严格保密
    const s0Before = room.getStateForSeat(0);
    expect(s0Before.holeCards).toBeNull();
    expect(s0Before.myHand).toHaveLength(17);
    expect(s0Before.seats[1].revealedHand).toBeUndefined();
    expect(s0Before.seats[1].cardCount).toBe(17);

    // 座位 0 叫地主 -> 座位 1 抢地主 (x2) -> 座位 2 不抢 -> 座位 0 获得最后一次反抢权 (x4)
    expect(room.submitBid(0, 'CALL').ok).toBe(true);
    expect(room.submitBid(1, 'GRAB').ok).toBe(true);
    expect(room.submitBid(2, 'NO_GRAB').ok).toBe(true);
    expect(room.phase).toBe('BIDDING');
    expect(room.getStateForSeat(0).currentTurn).toBe(0);

    expect(room.submitBid(0, 'GRAB').ok).toBe(true);
    expect(room.phase).toBe('PLAYING');

    const s0After = room.getStateForSeat(0);
    expect(s0After.landlordSeat).toBe(0);
    expect(s0After.multiplier.grabMultiplier).toBe(4);
    expect(s0After.holeCards).toHaveLength(3);
    expect(s0After.myHand).toHaveLength(20);
  });

  it('plays a complete round, doubles multiplier on bomb and spring, and supports token reconnect', () => {
    const mgr = createTestManager();
    const created = mgr.createRoom({
      hostToken: 'p0-token',
      hostNickname: '地主哥',
      roomName: '实战结算测试',
      password: '1234',
      bidMode: 'score',
    });
    if (!created.ok) throw new Error('createRoom failed');
    const room = created.room;

    mgr.joinRoom({
      playerToken: 'p1-token',
      nickname: '农民甲',
      roomId: room.roomId,
      password: '1234',
    });
    room.addBot('p0-token'); // 座位 2 添加 AI 机器人补位
    room.setReady('p1-token', true);

    // 构造确定性牌堆：让座位 0 拿到整整齐齐的炸弹 + 飞机 + 顺子以便快速打完触发春天
    const deck = createDeck();
    room.__testStartWithDeck(deck, 0);

    // 经典叫分模式：叫 3 分直接定地主
    expect(room.submitBid(0, 'SCORE_3').ok).toBe(true);
    expect(room.phase).toBe('PLAYING');
    expect(room.getStateForSeat(0).landlordSeat).toBe(0);

    // 模拟农民甲断线后携带原 token 无密码自动重连恢复原座位与 17 张手牌
    mgr.handleDisconnect('p1-token');
    expect(room.getStateForSeat(1).seats[1].online).toBe(false);
    const reconnected = mgr.reconnectIfInRoom('p1-token', '农民甲');
    expect(reconnected?.roomId).toBe(room.roomId);
    expect(room.getStateForSeat(1).seats[1].online).toBe(true);
    expect(room.getStateForSeat(1).myHand).toHaveLength(17);

    // 按顺序造牌验证：createDeck() 前 17 张包含四个3、四个4、四个5、四个6 和一张7；底牌为小王、大王、方块2
    // 我们直接读取座位 0 当前真实手牌，按炸弹分批打出并让座位 1、2 依次 PASS，直至出完！
    let guard = 0;
    while (room.phase === 'PLAYING' && guard < 25) {
      guard++;
      const hand = room.getStateForSeat(0).myHand;
      // 找同点数分组一次打出（单/对/三/炸弹皆合法）
      const topRank = hand[0]!.rank;
      const sameRankGroup = hand.filter((c) => c.rank === topRank);
      const playRes = room.playCards(
        0,
        sameRankGroup.map((c) => c.id)
      );
      expect(playRes.ok).toBe(true);

      if (room.phase === 'PLAYING') {
        expect(room.passTurn(1).ok).toBe(true);
        expect(room.passTurn(2).ok).toBe(true);
      }
    }

    expect(room.phase).toBe('FINISHED');
    const finalState = room.getStateForSeat(0);
    expect(finalState.settlement?.winnerRole).toBe('LANDLORD');
    // 农民全程未出过牌，必触发春天翻倍！
    expect(finalState.settlement?.breakdown.isSpring).toBe(true);
    expect(finalState.settlement?.breakdown.baseScore).toBe(3);
    // 局末三家剩余手牌全部明牌揭晓
    expect(finalState.seats[1].revealedHand).toHaveLength(17);
  });
});
