import type {
  BidActionType,
  BidMode,
  PersonalizedRoomState,
  PublicRoomSummary,
  SeatIndex,
} from './types.js';

export type ClientMessage =
  | {
      type: 'AUTH';
      playerToken: string;
      nickname: string;
    }
  | {
      type: 'LIST_PUBLIC_ROOMS';
    }
  | {
      type: 'CHECK_ROOM';
      roomId: string;
    }
  | {
      type: 'CREATE_ROOM';
      roomName: string;
      password?: string;
      bidMode: BidMode;
    }
  | {
      type: 'JOIN_ROOM';
      roomId: string;
      password?: string;
    }
  | {
      type: 'LEAVE_ROOM';
    }
  | {
      type: 'SET_READY';
      ready: boolean;
    }
  | {
      type: 'ADD_BOT';
      seat?: SeatIndex;
    }
  | {
      type: 'REMOVE_BOT';
      seat: SeatIndex;
    }
  | {
      type: 'KICK_PLAYER';
      seat: SeatIndex;
    }
  | {
      type: 'START_GAME';
    }
  | {
      type: 'SUBMIT_BID';
      action: BidActionType;
    }
  | {
      type: 'PLAY_CARDS';
      cardIds: string[];
    }
  | {
      type: 'PASS_TURN';
    }
  | {
      type: 'SET_AUTO_PLAY';
      autoPlay: boolean;
    }
  | {
      type: 'PING';
    };

export type ServerMessage =
  | {
      type: 'AUTH_OK';
      playerToken: string;
      nickname: string;
      reconnectedRoomId: string | null;
    }
  | {
      type: 'PUBLIC_ROOMS';
      rooms: PublicRoomSummary[];
    }
  | {
      type: 'ROOM_CHECK_RESULT';
      roomId: string;
      exists: boolean;
      hasPassword: boolean;
      roomName?: string;
      isFull?: boolean;
      phase?: string;
    }
  | {
      type: 'ROOM_STATE';
      state: PersonalizedRoomState;
    }
  | {
      type: 'LEFT_ROOM';
      reason?: string;
    }
  | {
      type: 'ERROR';
      code: string;
      message: string;
    }
  | {
      type: 'NOTICE';
      message: string;
    }
  | {
      type: 'PONG';
    };
