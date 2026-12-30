import React, { useMemo } from 'react';
import { useGameSocket } from './hooks/useGameSocket';
import { LobbyView } from './components/LobbyView';
import { TableView } from './components/TableView';

export const App: React.FC = () => {
  const socket = useGameSocket();

  const initialRoomIdFromUrl = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room')?.trim() ?? null;
    return room && /^\d{6}$/.test(room) ? room : null;
  }, []);

  return (
    <>
      {socket.noticeMessage && (
        <div className="fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-full border border-amber-300/50 bg-black/85 px-5 py-2 text-xs font-bold text-amber-200 shadow-2xl backdrop-blur-md sm:text-sm">
          {socket.noticeMessage}
        </div>
      )}

      {socket.roomState ? (
        <TableView
          state={socket.roomState}
          errorMessage={socket.errorMessage}
          onLeaveRoom={socket.leaveRoom}
          onSetReady={socket.setReady}
          onAddBot={socket.addBot}
          onRemoveBot={socket.removeBot}
          onKickPlayer={socket.kickPlayer}
          onStartGame={socket.startGame}
          onSubmitBid={socket.submitBid}
          onPlayCards={socket.playCards}
          onPassTurn={socket.passTurn}
          onSetAutoPlay={socket.setAutoPlay}
        />
      ) : (
        <LobbyView
          nickname={socket.nickname}
          connected={socket.connected}
          publicRooms={socket.publicRooms}
          roomCheckInfo={socket.roomCheckInfo}
          errorMessage={socket.errorMessage}
          initialRoomIdFromUrl={initialRoomIdFromUrl}
          onUpdateNickname={socket.updateNickname}
          onRefreshRooms={socket.refreshPublicRooms}
          onCheckRoom={socket.checkRoom}
          onCreateRoom={socket.createRoom}
          onJoinRoom={socket.joinRoom}
        />
      )}
    </>
  );
};
