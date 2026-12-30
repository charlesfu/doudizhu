import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BidActionType,
  BidMode,
  ClientMessage,
  PersonalizedRoomState,
  PublicRoomSummary,
  SeatIndex,
  ServerMessage,
} from '@doudizhu/shared';
import { generateSessionToken, randomFunNickname } from '../utils/clipboard';

const TOKEN_STORAGE_KEY = 'ddz_player_token_v1';
const NICK_STORAGE_KEY = 'ddz_player_nickname_v1';
const ROOM_PWD_SESSION_KEY = 'ddz_room_passwords_v1';

function loadOrCreateToken(): string {
  const cached = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (cached && cached.length >= 8) return cached;
  const fresh = generateSessionToken();
  localStorage.setItem(TOKEN_STORAGE_KEY, fresh);
  return fresh;
}

function loadOrCreateNickname(): string {
  const cached = localStorage.getItem(NICK_STORAGE_KEY)?.trim();
  if (cached) return cached;
  const fresh = randomFunNickname();
  localStorage.setItem(NICK_STORAGE_KEY, fresh);
  return fresh;
}

function saveRoomPasswordCache(roomId: string, password?: string): void {
  if (!password) return;
  try {
    const raw = sessionStorage.getItem(ROOM_PWD_SESSION_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[roomId] = password;
    sessionStorage.setItem(ROOM_PWD_SESSION_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getCachedRoomPassword(roomId: string): string | undefined {
  try {
    const raw = sessionStorage.getItem(ROOM_PWD_SESSION_KEY);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[roomId];
  } catch {
    return undefined;
  }
}

export interface RoomCheckInfo {
  roomId: string;
  exists: boolean;
  hasPassword: boolean;
  roomName?: string;
  isFull?: boolean;
  phase?: string;
}

export function useGameSocket() {
  const [playerToken] = useState<string>(loadOrCreateToken);
  const [nickname, setNicknameState] = useState<string>(loadOrCreateNickname);
  const [connected, setConnected] = useState<boolean>(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [roomState, setRoomState] = useState<PersonalizedRoomState | null>(null);
  const [roomCheckInfo, setRoomCheckInfo] = useState<RoomCheckInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const nicknameRef = useRef<string>(nickname);
  nicknameRef.current = nickname;

  const pendingPasswordRef = useRef<{ roomId?: string; password?: string } | null>(
    null
  );

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  useEffect(() => {
    let unmounted = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let retryCount = 0;

    function connect() {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        retryCount = 0;
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'AUTH',
            playerToken,
            nickname: nicknameRef.current,
          } satisfies ClientMessage)
        );

        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PING' } satisfies ClientMessage));
          }
        }, 20_000);
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'AUTH_OK': {
            if (!msg.reconnectedRoomId) {
              setRoomState(null);
            }
            break;
          }
          case 'PUBLIC_ROOMS': {
            setPublicRooms(msg.rooms);
            break;
          }
          case 'ROOM_CHECK_RESULT': {
            setRoomCheckInfo({
              roomId: msg.roomId,
              exists: msg.exists,
              hasPassword: msg.hasPassword,
              roomName: msg.roomName,
              isFull: msg.isFull,
              phase: msg.phase,
            });
            break;
          }
          case 'ROOM_STATE': {
            if (pendingPasswordRef.current?.password) {
              saveRoomPasswordCache(
                msg.state.roomId,
                pendingPasswordRef.current.password
              );
              pendingPasswordRef.current = null;
            }
            setRoomState(msg.state);
            setErrorMessage(null);
            break;
          }
          case 'LEFT_ROOM': {
            setRoomState(null);
            if (msg.reason) {
              setNoticeMessage(msg.reason);
            }
            break;
          }
          case 'ERROR': {
            setErrorMessage(msg.message);
            break;
          }
          case 'NOTICE': {
            setNoticeMessage(msg.message);
            break;
          }
          case 'PONG':
            break;
        }
      };

      ws.onclose = (ev) => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (unmounted) return;
        setConnected(false);
        // 4000 代表同一用户打开新连接主动顶替旧连接，无需旧连接无限抢连
        if (ev.code === 4000) return;

        const delay = Math.min(1000 * 2 ** retryCount, 6000);
        retryCount++;
        reconnectTimer = setTimeout(connect, delay);
      };
    }

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      wsRef.current?.close();
    };
  }, [playerToken]);

  // 自动消失的提示气泡
  useEffect(() => {
    if (!noticeMessage) return;
    const t = setTimeout(() => setNoticeMessage(null), 4000);
    return () => clearTimeout(t);
  }, [noticeMessage]);

  useEffect(() => {
    if (!errorMessage) return;
    const t = setTimeout(() => setErrorMessage(null), 4500);
    return () => clearTimeout(t);
  }, [errorMessage]);

  const updateNickname = useCallback(
    (nextNick: string) => {
      const clean = nextNick.trim().slice(0, 16);
      if (!clean) return;
      setNicknameState(clean);
      localStorage.setItem(NICK_STORAGE_KEY, clean);
      sendMessage({ type: 'AUTH', playerToken, nickname: clean });
    },
    [playerToken, sendMessage]
  );

  const createRoom = useCallback(
    (params: { roomName: string; password?: string; bidMode: BidMode }) => {
      const cleanPwd = params.password?.trim() || undefined;
      pendingPasswordRef.current = { password: cleanPwd };
      setErrorMessage(null);
      sendMessage({
        type: 'CREATE_ROOM',
        roomName: params.roomName,
        password: cleanPwd,
        bidMode: params.bidMode,
      });
    },
    [sendMessage]
  );

  const joinRoom = useCallback(
    (params: { roomId: string; password?: string }) => {
      const cleanPwd = params.password?.trim() || undefined;
      pendingPasswordRef.current = {
        roomId: params.roomId.trim(),
        password: cleanPwd,
      };
      setErrorMessage(null);
      sendMessage({
        type: 'JOIN_ROOM',
        roomId: params.roomId.trim(),
        password: cleanPwd,
      });
    },
    [sendMessage]
  );

  const checkRoom = useCallback(
    (roomId: string) => {
      const clean = roomId.trim();
      if (clean.length !== 6) {
        setRoomCheckInfo(null);
        return;
      }
      sendMessage({ type: 'CHECK_ROOM', roomId: clean });
    },
    [sendMessage]
  );

  return {
    playerToken,
    nickname,
    connected,
    publicRooms,
    roomState,
    roomCheckInfo,
    errorMessage,
    noticeMessage,
    clearError: () => setErrorMessage(null),
    updateNickname,
    refreshPublicRooms: () => sendMessage({ type: 'LIST_PUBLIC_ROOMS' }),
    checkRoom,
    createRoom,
    joinRoom,
    leaveRoom: () => sendMessage({ type: 'LEAVE_ROOM' }),
    setReady: (ready: boolean) => sendMessage({ type: 'SET_READY', ready }),
    addBot: (seat?: SeatIndex) => sendMessage({ type: 'ADD_BOT', seat }),
    removeBot: (seat: SeatIndex) => sendMessage({ type: 'REMOVE_BOT', seat }),
    kickPlayer: (seat: SeatIndex) => sendMessage({ type: 'KICK_PLAYER', seat }),
    startGame: () => sendMessage({ type: 'START_GAME' }),
    submitBid: (action: BidActionType) =>
      sendMessage({ type: 'SUBMIT_BID', action }),
    playCards: (cardIds: string[]) =>
      sendMessage({ type: 'PLAY_CARDS', cardIds }),
    passTurn: () => sendMessage({ type: 'PASS_TURN' }),
    setAutoPlay: (autoPlay: boolean) =>
      sendMessage({ type: 'SET_AUTO_PLAY', autoPlay }),
  };
}
