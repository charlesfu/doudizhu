import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { ClientMessage, ServerMessage } from '@doudizhu/shared';
import { RoomManager } from './RoomManager.js';
import type { GameRoom, RoomTimerConfig } from './GameRoom.js';

interface ClientConnection {
  ws: WebSocket;
  playerToken: string | null;
  nickname: string;
}

export function createGameServer(options?: {
  timerOverrides?: Partial<RoomTimerConfig>;
}) {
  const app = express();
  app.use(express.json());

  const connectionsByToken = new Map<string, ClientConnection>();
  const allConnections = new Set<ClientConnection>();

  function send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  function broadcastRoomState(room: GameRoom): void {
    for (const { token, seat } of room.getHumanTokens()) {
      const conn = connectionsByToken.get(token);
      if (conn) {
        send(conn.ws, {
          type: 'ROOM_STATE',
          state: room.getStateForSeat(seat),
        });
      }
    }
  }

  let roomManager: RoomManager;

  function broadcastLobbyToIdlePlayers(): void {
    const publicRooms = roomManager.listPublicRooms();
    for (const conn of allConnections) {
      if (!conn.playerToken) continue;
      if (!roomManager.getRoomByPlayer(conn.playerToken)) {
        send(conn.ws, { type: 'PUBLIC_ROOMS', rooms: publicRooms });
      }
    }
  }

  roomManager = new RoomManager(
    {
      onStateChange: (room) => {
        broadcastRoomState(room);
      },
      onNotice: (room, message, targetToken) => {
        if (targetToken) {
          const conn = connectionsByToken.get(targetToken);
          if (conn) send(conn.ws, { type: 'NOTICE', message });
          return;
        }
        for (const { token } of room.getHumanTokens()) {
          const conn = connectionsByToken.get(token);
          if (conn) send(conn.ws, { type: 'NOTICE', message });
        }
      },
      onPlayerKicked: (_room, kickedToken, reason) => {
        roomManager.handlePlayerKickedMapping(kickedToken);
        const conn = connectionsByToken.get(kickedToken);
        if (conn) {
          send(conn.ws, { type: 'LEFT_ROOM', reason });
          send(conn.ws, {
            type: 'PUBLIC_ROOMS',
            rooms: roomManager.listPublicRooms(),
          });
        }
      },
      onLobbyChanged: () => {
        broadcastLobbyToIdlePlayers();
      },
    },
    options?.timerOverrides
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', publicRooms: roomManager.listPublicRooms().length });
  });

  // 生产环境：若前端已构建，由同一端口托管静态页面
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const cleanupTimer = setInterval(() => {
    roomManager.cleanupStaleRooms();
  }, 60_000);
  cleanupTimer.unref();

  wss.on('connection', (ws) => {
    const conn: ClientConnection = {
      ws,
      playerToken: null,
      nickname: '玩家',
    };
    allConnections.add(conn);

    ws.on('message', (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(rawData)) as ClientMessage;
      } catch {
        send(ws, { type: 'ERROR', code: 'BAD_JSON', message: '无效的消息格式' });
        return;
      }

      if (msg.type === 'PING') {
        send(ws, { type: 'PONG' });
        return;
      }

      if (msg.type === 'AUTH') {
        const cleanToken = msg.playerToken?.trim();
        const cleanNick = msg.nickname?.trim().slice(0, 16) || '神秘牌友';
        if (!cleanToken || cleanToken.length < 6) {
          send(ws, {
            type: 'ERROR',
            code: 'INVALID_TOKEN',
            message: '无效的会话凭证',
          });
          return;
        }

        // 若同一 token 存在旧连接，先安全替换旧连接避免误触发离线
        const oldConn = connectionsByToken.get(cleanToken);
        if (oldConn && oldConn !== conn) {
          oldConn.playerToken = null;
          try {
            oldConn.ws.close(4000, 'Replaced by new session');
          } catch {
            // ignore close error
          }
        }

        conn.playerToken = cleanToken;
        conn.nickname = cleanNick;
        connectionsByToken.set(cleanToken, conn);

        const reconnectedRoom = roomManager.reconnectIfInRoom(
          cleanToken,
          cleanNick
        );
        send(ws, {
          type: 'AUTH_OK',
          playerToken: cleanToken,
          nickname: cleanNick,
          reconnectedRoomId: reconnectedRoom ? reconnectedRoom.roomId : null,
        });

        if (reconnectedRoom) {
          const seat = reconnectedRoom.findSeatByToken(cleanToken);
          if (seat !== null) {
            send(ws, {
              type: 'ROOM_STATE',
              state: reconnectedRoom.getStateForSeat(seat),
            });
          }
        } else {
          send(ws, {
            type: 'PUBLIC_ROOMS',
            rooms: roomManager.listPublicRooms(),
          });
        }
        return;
      }

      if (!conn.playerToken) {
        send(ws, {
          type: 'ERROR',
          code: 'UNAUTHENTICATED',
          message: '请先设置昵称完成连接认证',
        });
        return;
      }

      const token = conn.playerToken;

      switch (msg.type) {
        case 'LIST_PUBLIC_ROOMS': {
          send(ws, {
            type: 'PUBLIC_ROOMS',
            rooms: roomManager.listPublicRooms(),
          });
          break;
        }

        case 'CHECK_ROOM': {
          const target = roomManager.getRoom(msg.roomId);
          if (!target) {
            send(ws, {
              type: 'ROOM_CHECK_RESULT',
              roomId: msg.roomId.trim(),
              exists: false,
              hasPassword: false,
            });
          } else {
            send(ws, {
              type: 'ROOM_CHECK_RESULT',
              roomId: target.roomId,
              exists: true,
              hasPassword: target.hasPassword,
              roomName: target.roomName,
              isFull: target.getOccupiedCount() >= 3,
              phase: target.phase,
            });
          }
          break;
        }

        case 'CREATE_ROOM': {
          const res = roomManager.createRoom({
            hostToken: token,
            hostNickname: conn.nickname,
            roomName: msg.roomName,
            password: msg.password,
            bidMode: msg.bidMode ?? 'grab',
          });
          if (!res.ok) {
            send(ws, {
              type: 'ERROR',
              code: 'CREATE_FAILED',
              message: res.error,
            });
          }
          break;
        }

        case 'JOIN_ROOM': {
          const res = roomManager.joinRoom({
            playerToken: token,
            nickname: conn.nickname,
            roomId: msg.roomId,
            password: msg.password,
          });
          if (!res.ok) {
            send(ws, {
              type: 'ERROR',
              code: res.code,
              message: res.error,
            });
          }
          break;
        }

        case 'LEAVE_ROOM': {
          roomManager.leaveCurrentRoom(token);
          send(ws, { type: 'LEFT_ROOM' });
          send(ws, {
            type: 'PUBLIC_ROOMS',
            rooms: roomManager.listPublicRooms(),
          });
          break;
        }

        case 'SET_READY': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.setReady(token, msg.ready);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'READY_ERROR', message: res.error });
          }
          break;
        }

        case 'ADD_BOT': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.addBot(token, msg.seat);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'BOT_ERROR', message: res.error });
          }
          break;
        }

        case 'REMOVE_BOT': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.removeBot(token, msg.seat);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'BOT_ERROR', message: res.error });
          }
          break;
        }

        case 'KICK_PLAYER': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.kickPlayer(token, msg.seat);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'KICK_ERROR', message: res.error });
          }
          break;
        }

        case 'START_GAME': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.startGame(token);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'START_ERROR', message: res.error });
          }
          break;
        }

        case 'SUBMIT_BID': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.submitBidByToken(token, msg.action);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'BID_ERROR', message: res.error });
          }
          break;
        }

        case 'PLAY_CARDS': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.playCardsByToken(token, msg.cardIds);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'PLAY_ERROR', message: res.error });
          }
          break;
        }

        case 'PASS_TURN': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          const res = room.passTurnByToken(token);
          if (!res.ok && res.error) {
            send(ws, { type: 'ERROR', code: 'PASS_ERROR', message: res.error });
          }
          break;
        }

        case 'SET_AUTO_PLAY': {
          const room = roomManager.getRoomByPlayer(token);
          if (!room) break;
          room.setAutoPlay(token, msg.autoPlay);
          break;
        }
      }
    });

    ws.on('close', () => {
      allConnections.delete(conn);
      if (conn.playerToken) {
        const mapped = connectionsByToken.get(conn.playerToken);
        if (mapped === conn) {
          connectionsByToken.delete(conn.playerToken);
          roomManager.handleDisconnect(conn.playerToken);
        }
      }
    });
  });

  function close(): Promise<void> {
    clearInterval(cleanupTimer);
    return new Promise((resolve) => {
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close(() => {
        server.close(() => resolve());
      });
    });
  }

  return { app, server, wss, roomManager, close };
}

// 当直接作为入口启动时，监听指定端口
const isMainEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainEntry) {
  const port = Number(process.env.PORT ?? 3001);
  const { server } = createGameServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`[DouDizhu Server] HTTP & WebSocket running on http://localhost:${port}`);
  });
}
