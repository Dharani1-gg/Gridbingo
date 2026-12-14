import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { AuthScreen } from './components/AuthScreen';
import { BoardSetupView } from './components/BoardSetupView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HistoryPage } from './components/HistoryPage';
import { HomePage } from './components/HomePage';
import { LeaderboardPage } from './components/LeaderboardPage';
import { LiveGameView } from './components/LiveGameView';
import { LobbyView } from './components/LobbyView';
import { ProfilePage } from './components/ProfilePage';
import { TopBar, type AppView } from './components/TopBar';
import { VictoryModal } from './components/VictoryModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { addFriendByUid, fetchFriendsList, persistMatchAndClaimStats } from './lib/firestoreService';
import {
  isSoundMuted,
  playAnnounceSound,
  playLetterStrikeSound,
  playTileMarkSound,
  playVictoryFanfare,
  setSoundMuted,
} from './lib/sound';
import type {
  ChatMessageEvent,
  EmojiReactionEvent,
  PrivatePlayerState,
  PublicRoomState,
} from './shared/types';

function getInitialRoomParam(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('room')?.trim().toUpperCase();
  return code && /^[A-Z0-9]{6,8}$/.test(code) ? code : null;
}

function GridBingoApp() {
  const { user, profile, authReady, emailVerified, refreshProfile } = useAuth();

  const [activeView, setActiveView] = useState<AppView>('home');
  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(() => getInitialRoomParam());
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [privateState, setPrivateState] = useState<PrivatePlayerState | null>(null);
  const [reactions, setReactions] = useState<EmojiReactionEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageEvent[]>([]);
  const [socketBanner, setSocketBanner] = useState<string | null>(null);
  const [soundMuted, setMutedState] = useState<boolean>(() => isSoundMuted());
  const [addedFriends, setAddedFriends] = useState<Set<string>>(new Set());

  const socketRef = useRef<Socket | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  const claimedMatchIdsRef = useRef<Set<string>>(new Set());
  const prevAnnouncedCountRef = useRef<number>(0);

  useEffect(() => {
    activeRoomCodeRef.current = room?.roomCode ?? null;
  }, [room?.roomCode]);

  // Load current friends set so UI can show friend status
  useEffect(() => {
    if (!user || !emailVerified) {
      setAddedFriends(new Set());
      return;
    }
    fetchFriendsList(user.uid)
      .then((list) => {
        setAddedFriends(new Set(list.map((f) => f.friendUid)));
      })
      .catch(() => {
        // Non-blocking
      });
  }, [user, emailVerified]);

  // Connect Socket.IO when authenticated & verified
  useEffect(() => {
    if (!authReady || !user || !emailVerified) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setRoom(null);
      setPrivateState(null);
      return;
    }

    let cancelled = false;

    const connectSocket = async () => {
      const token = await user.getIdToken();
      if (cancelled) return;

      const socket = io({
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 800,
      });

      socketRef.current = socket;

      socket.on('connect', async () => {
        setSocketBanner(null);
        // Refresh token for future reconnects
        try {
          const freshToken = await user.getIdToken();
          socket.auth = { token: freshToken };
        } catch {
          // Ignore token refresh errors
        }

        // Auto-rejoin existing room on reconnect or URL invite
        const codeToRejoin = activeRoomCodeRef.current || pendingRoomCode;
        if (codeToRejoin) {
          socket.emit(
            'room:join',
            {
              roomCode: codeToRejoin,
              username: profile?.username || user.displayName || 'Player',
              avatarId: profile?.avatarId || 'fox',
            },
            (res: { ok: boolean; state?: PublicRoomState; privateState?: PrivatePlayerState; error?: string }) => {
              if (res?.ok && res.state) {
                setRoom(res.state);
                if (res.privateState) setPrivateState(res.privateState);
                setPendingRoomCode(null);
              } else if (pendingRoomCode) {
                setSocketBanner(res?.error || 'Could not join invited room.');
                setPendingRoomCode(null);
              }
            }
          );
        }
      });

      socket.on('disconnect', () => {
        if (activeRoomCodeRef.current) {
          setSocketBanner('Connection interrupted — reconnecting to your match...');
        }
      });

      socket.on('room:state', (nextState: PublicRoomState) => {
        if (nextState.announcedNumbers.length > prevAnnouncedCountRef.current) {
          playAnnounceSound();
        }
        prevAnnouncedCountRef.current = nextState.announcedNumbers.length;
        setRoom(nextState);
      });

      socket.on('room:private_state', (nextPrivate: PrivatePlayerState) => {
        setPrivateState(nextPrivate);
      });

      socket.on('room:chat_history', (history: ChatMessageEvent[]) => {
        setChatMessages(history);
      });

      socket.on('room:chat_message', (msg: ChatMessageEvent) => {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev.slice(-49), msg];
        });
      });

      socket.on('room:reaction', (event: EmojiReactionEvent) => {
        setReactions((prev) => [...prev.slice(-18), event]);
        setTimeout(() => {
          setReactions((prev) => prev.filter((item) => item.id !== event.id));
        }, 2700);
      });

      socket.on('room:notice', (payload: { message?: string }) => {
        if (payload?.message) {
          setSocketBanner(payload.message);
          setTimeout(() => setSocketBanner(null), 4000);
        }
      });

      socket.on('room:kicked', (payload: { reason?: string }) => {
        setRoom(null);
        setPrivateState(null);
        setChatMessages([]);
        setSocketBanner(payload?.reason || 'You were removed from the room.');
      });
    };

    void connectSocket();

    return () => {
      cancelled = true;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid, emailVerified]);

  // Persist completed match and claim verified player stats once per matchId
  useEffect(() => {
    if (!room || room.phase !== 'FINISHED' || !room.finishedSummary || !user) return;
    const summary = room.finishedSummary;
    if (claimedMatchIdsRef.current.has(summary.matchId)) return;
    claimedMatchIdsRef.current.add(summary.matchId);
    playVictoryFanfare();

    void persistMatchAndClaimStats(user.uid, summary)
      .then((claimed) => {
        if (claimed) {
          void refreshProfile();
        }
      })
      .catch((err) => {
        console.error('Failed to persist match stats:', err);
      });
  }, [room, user, refreshProfile]);

  const emitAck = useCallback(<T = Record<string, unknown>>(event: string, payload: Record<string, unknown>): Promise<T> => {
    return new Promise((resolve, reject) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        reject(new Error('Connecting to multiplayer server — please try again in a moment.'));
        return;
      }
      socket.emit(event, payload, (res: { ok: boolean; error?: string } & T) => {
        if (!res?.ok) {
          reject(new Error(res?.error || 'Action rejected by server.'));
          return;
        }
        resolve(res);
      });
    });
  }, []);

  const handleCreateRoom = async (word: string, maxPlayers: number) => {
    const res = await emitAck<{ roomCode: string; state: PublicRoomState }>('room:create', {
      word,
      maxPlayers,
      username: profile?.username || user?.displayName || 'Player',
      avatarId: profile?.avatarId || 'fox',
    });
    setChatMessages([]);
    prevAnnouncedCountRef.current = 0;
    setRoom(res.state);
    window.history.replaceState({}, '', `?room=${res.roomCode}`);
  };

  const handleJoinRoom = async (roomCode: string, usernameOverride?: string) => {
    const cleanCode = roomCode.trim().toUpperCase();
    const res = await emitAck<{
      roomCode: string;
      state: PublicRoomState;
      privateState?: PrivatePlayerState;
    }>('room:join', {
      roomCode: cleanCode,
      username: usernameOverride || profile?.username || user?.displayName || 'Player',
      avatarId: profile?.avatarId || 'fox',
    });
    setRoom(res.state);
    if (res.privateState) setPrivateState(res.privateState);
    prevAnnouncedCountRef.current = res.state.announcedNumbers.length;
    window.history.replaceState({}, '', `?room=${res.roomCode}`);
  };

  const handleLeaveRoom = async () => {
    if (room) {
      await emitAck('room:leave', { roomCode: room.roomCode }).catch(() => undefined);
    }
    setRoom(null);
    setPrivateState(null);
    setChatMessages([]);
    prevAnnouncedCountRef.current = 0;
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleAddFriend = async (friendUid: string) => {
    if (!user) return;
    await addFriendByUid(user.uid, friendUid);
    setAddedFriends((prev) => new Set(prev).add(friendUid));
  };

  const toggleMute = () => {
    const next = !soundMuted;
    setMutedState(next);
    setSoundMuted(next);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FFFBF2] flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-pixel text-3xl font-bold text-[#1C1917]">GRIDBINGO</p>
          <p className="text-sm text-stone-500">Loading arcade...</p>
        </div>
      </div>
    );
  }

  if (!user || !emailVerified) {
    return <AuthScreen pendingRoomCode={pendingRoomCode} />;
  }

  return (
    <div className="min-h-screen bg-[#FFFBF2] text-[#1C1917]">
      <TopBar
        activeView={activeView}
        inRoom={Boolean(room)}
        soundMuted={soundMuted}
        onToggleMute={toggleMute}
        onNavigate={(view) => setActiveView(view)}
        onQuickCreateRoom={() => {
          void handleCreateRoom('DREAM', 6);
        }}
        onLeaveRoom={() => {
          void handleLeaveRoom();
        }}
      />

      {socketBanner && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="rounded-2xl border-2 border-[#FFB800] bg-[#FFB800]/20 px-4 py-2.5 text-sm font-semibold text-[#1C1917] flex items-center justify-between gap-4">
            <span>{socketBanner}</span>
            <button
              type="button"
              onClick={() => setSocketBanner(null)}
              className="text-xs font-bold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {room ? (
        <>
          {room.phase === 'LOBBY' && (
            <LobbyView
              room={room}
              myUid={user.uid}
              chatMessages={chatMessages}
              onToggleReady={() => emitAck('room:toggle_ready', { roomCode: room.roomCode }).then(() => undefined)}
              onUpdateSettings={(word, maxPlayers) =>
                emitAck('room:update_settings', { roomCode: room.roomCode, word, maxPlayers }).then(() => undefined)
              }
              onKickPlayer={(targetUid) =>
                emitAck('room:kick', { roomCode: room.roomCode, targetUid }).then(() => undefined)
              }
              onStartSetup={() => emitAck('room:start_setup', { roomCode: room.roomCode }).then(() => undefined)}
              onSendChat={(text) => emitAck('room:chat', { roomCode: room.roomCode, text }).then(() => undefined)}
              onAddFriend={handleAddFriend}
              addedFriends={addedFriends}
            />
          )}

          {room.phase === 'BOARD_SETUP' && (
            <BoardSetupView
              room={room}
              privateState={privateState}
              myUid={user.uid}
              onSubmitBoard={(board) =>
                emitAck('board:submit', { roomCode: room.roomCode, board }).then(() => undefined)
              }
            />
          )}

          {room.phase === 'PLAYING' && (
            <LiveGameView
              room={room}
              privateState={privateState}
              myUid={user.uid}
              reactions={reactions}
              chatMessages={chatMessages}
              onAnnounceNumber={(number) =>
                emitAck('game:announce_number', { roomCode: room.roomCode, number }).then(() => undefined)
              }
              onEndTurn={() => emitAck('game:end_turn', { roomCode: room.roomCode }).then(() => undefined)}
              onToggleMark={async (cellIndex) => {
                await emitAck('game:toggle_mark', { roomCode: room.roomCode, cellIndex });
                playTileMarkSound();
              }}
              onToggleLetter={async (slotIndex) => {
                await emitAck('game:toggle_letter', { roomCode: room.roomCode, slotIndex });
                playLetterStrikeSound();
              }}
              onDeclareWinner={() =>
                emitAck('game:declare_winner', { roomCode: room.roomCode }).then(() => undefined)
              }
              onReact={(emoji) => emitAck('room:react', { roomCode: room.roomCode, emoji }).then(() => undefined)}
              onSendChat={(text) => emitAck('room:chat', { roomCode: room.roomCode, text }).then(() => undefined)}
              onAddFriend={handleAddFriend}
              addedFriends={addedFriends}
            />
          )}

          {room.phase === 'FINISHED' && (
            <VictoryModal
              room={room}
              myUid={user.uid}
              onPlayAgain={() => emitAck('room:reset_to_lobby', { roomCode: room.roomCode }).then(() => undefined)}
              onLeaveRoom={handleLeaveRoom}
              onAddFriend={handleAddFriend}
              addedFriends={addedFriends}
            />
          )}
        </>
      ) : (
        <>
          {activeView === 'home' && (
            <HomePage
              initialJoinCode={pendingRoomCode || ''}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
              onNavigate={setActiveView}
            />
          )}
          {activeView === 'leaderboard' && <LeaderboardPage />}
          {activeView === 'history' && <HistoryPage />}
          {activeView === 'profile' && <ProfilePage />}
        </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <GridBingoApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
