import { useEffect, useMemo, useRef, useState } from 'react';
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
  announceNumberInFirestore,
  buildPublicRoomState,
  claimHostIfOffline,
  clearPrivateBoardOnEnterLobby,
  createRoomInFirestore,
  declareWinnerInFirestore,
  endTurnInFirestore,
  joinRoomInFirestore,
  kickPlayerInFirestore,
  leaveRoomInFirestore,
  resetToLobbyInFirestore,
  sendPresenceHeartbeat,
  sendRoomChatInFirestore,
  sendRoomReactionInFirestore,
  startBoardSetupInFirestore,
  submitBoardInFirestore,
  subscribeToRoom,
  toggleLetterInFirestore,
  toggleMarkInFirestore,
  toggleReadyInFirestore,
  tryTransitionToPlaying,
  updateLobbySettingsInFirestore,
  type RoomDocRaw,
  type RoomPlayerRaw,
} from './lib/roomService';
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
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [roomRaw, setRoomRaw] = useState<RoomDocRaw | null>(null);
  const [playersRaw, setPlayersRaw] = useState<RoomPlayerRaw[]>([]);
  const [privateRaw, setPrivateRaw] = useState<PrivatePlayerState | null>(null);
  const [privateRoundNumber, setPrivateRoundNumber] = useState<number>(0);
  const [reactions, setReactions] = useState<EmojiReactionEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageEvent[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [soundMuted, setMutedState] = useState<boolean>(() => isSoundMuted());
  const [addedFriends, setAddedFriends] = useState<Set<string>>(new Set());

  const claimedMatchIdsRef = useRef<Set<string>>(new Set());
  const prevAnnouncedCountRef = useRef<number>(0);
  const leavingExplicitlyRef = useRef<boolean>(false);

  const room = useMemo(() => {
    if (!roomRaw) return null;
    return buildPublicRoomState(roomRaw, playersRaw);
  }, [roomRaw, playersRaw]);

  const privateState = useMemo<PrivatePlayerState | null>(() => {
    if (!privateRaw || !roomRaw) return null;
    const isCurrentRound = privateRoundNumber === roomRaw.roundNumber;
    return {
      ...privateRaw,
      boardSubmitted: privateRaw.boardSubmitted && isCurrentRound,
      board: isCurrentRound ? privateRaw.board : [],
      markedIndices: isCurrentRound ? privateRaw.markedIndices : [],
      struckLetterIndices: isCurrentRound ? privateRaw.struckLetterIndices : [],
    };
  }, [privateRaw, privateRoundNumber, roomRaw]);

  // Load current friends list
  useEffect(() => {
    if (!user || !emailVerified) {
      setAddedFriends(new Set());
      return;
    }
    fetchFriendsList(user.uid)
      .then((list) => {
        setAddedFriends(new Set(list.map((f) => f.friendUid)));
      })
      .catch(() => undefined);
  }, [user, emailVerified]);

  // Auto-join / reconnect if ?room=XXXXXX is in the URL
  useEffect(() => {
    if (!authReady || !user || !emailVerified || !pendingRoomCode || activeRoomCode) return;
    const code = pendingRoomCode;
    setPendingRoomCode(null);

    void joinRoomInFirestore(
      code,
      user.uid,
      profile?.username || user.displayName || 'Player',
      profile?.avatarId || 'fox'
    )
      .then((joinedCode) => {
        leavingExplicitlyRef.current = false;
        setActiveRoomCode(joinedCode);
      })
      .catch((err) => {
        setBanner(err instanceof Error ? err.message : 'Could not join invited room.');
        window.history.replaceState({}, '', window.location.pathname);
      });
  }, [authReady, user, emailVerified, pendingRoomCode, activeRoomCode, profile?.username, profile?.avatarId]);

  // Real-time Firestore room subscription
  useEffect(() => {
    if (!authReady || !user || !emailVerified || !activeRoomCode) {
      setRoomRaw(null);
      setPlayersRaw([]);
      setPrivateRaw(null);
      setChatMessages([]);
      return;
    }

    const unsub = subscribeToRoom(activeRoomCode, user.uid, {
      onRoom: (nextRoom) => {
        if (!nextRoom) {
          setActiveRoomCode(null);
          setRoomRaw(null);
          window.history.replaceState({}, '', window.location.pathname);
          return;
        }
        if (!nextRoom.participantUids.includes(user.uid)) {
          if (!leavingExplicitlyRef.current) {
            setBanner('You were removed from the room.');
          }
          leavingExplicitlyRef.current = false;
          setActiveRoomCode(null);
          setRoomRaw(null);
          window.history.replaceState({}, '', window.location.pathname);
          return;
        }
        if (nextRoom.announcedNumbers.length > prevAnnouncedCountRef.current) {
          playAnnounceSound();
        }
        prevAnnouncedCountRef.current = nextRoom.announcedNumbers.length;
        setRoomRaw(nextRoom);
      },
      onPlayers: (nextPlayers) => {
        setPlayersRaw(nextPlayers);
      },
      onPrivateBoard: (nextBoard, roundNum) => {
        setPrivateRaw(nextBoard);
        setPrivateRoundNumber(roundNum);
      },
      onMessages: (msgs) => {
        setChatMessages(msgs);
      },
      onReaction: (reaction) => {
        setReactions((prev) => [...prev.slice(-18), reaction]);
        setTimeout(() => {
          setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
        }, 2700);
      },
      onError: (err) => {
        console.error('Room sync error:', err);
      },
    });

    return unsub;
  }, [authReady, user, emailVerified, activeRoomCode]);

  // Clear stale private board when returning to LOBBY for a new round
  useEffect(() => {
    if (!user || !activeRoomCode || !roomRaw || roomRaw.phase !== 'LOBBY') return;
    if (privateRaw?.boardSubmitted) {
      void clearPrivateBoardOnEnterLobby(activeRoomCode, user.uid);
    }
  }, [user, activeRoomCode, roomRaw?.phase, privateRaw?.boardSubmitted]);

  // Transition BOARD_SETUP -> PLAYING automatically when all players have submitted boards
  useEffect(() => {
    if (!room || room.phase !== 'BOARD_SETUP') return;
    if (room.players.length >= 2 && room.players.every((p) => p.boardSubmitted)) {
      void tryTransitionToPlaying(room.roomCode, room.players);
    }
  }, [room]);

  // Presence heartbeat + controlled offline host transfer
  useEffect(() => {
    if (!user || !activeRoomCode) return;

    void sendPresenceHeartbeat(activeRoomCode, user.uid, true);
    const interval = setInterval(() => {
      void sendPresenceHeartbeat(activeRoomCode, user.uid, true);
    }, 25000);

    const handleBeforeUnload = () => {
      void sendPresenceHeartbeat(activeRoomCode, user.uid, false);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [user, activeRoomCode]);

  useEffect(() => {
    if (!user || !room || !roomRaw || room.hostUid === user.uid) return;
    const hostPlayer = room.players.find((p) => p.uid === room.hostUid);
    if (hostPlayer && !hostPlayer.online) {
      const earliestOnline = room.players.find((p) => p.online && p.uid !== room.hostUid);
      if (earliestOnline?.uid === user.uid) {
        void claimHostIfOffline(room.roomCode, user.uid);
      }
    }
  }, [user, room, roomRaw]);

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

  const handleCreateRoom = async (word: string, maxPlayers: number) => {
    if (!user) return;
    leavingExplicitlyRef.current = false;
    prevAnnouncedCountRef.current = 0;
    const roomCode = await createRoomInFirestore(
      user.uid,
      profile?.username || user.displayName || 'Player',
      profile?.avatarId || 'fox',
      word,
      maxPlayers
    );
    setActiveRoomCode(roomCode);
    window.history.replaceState({}, '', `?room=${roomCode}`);
  };

  const handleJoinRoom = async (roomCode: string, usernameOverride?: string) => {
    if (!user) return;
    leavingExplicitlyRef.current = false;
    prevAnnouncedCountRef.current = 0;
    const joinedCode = await joinRoomInFirestore(
      roomCode,
      user.uid,
      usernameOverride || profile?.username || user.displayName || 'Player',
      profile?.avatarId || 'fox'
    );
    setActiveRoomCode(joinedCode);
    window.history.replaceState({}, '', `?room=${joinedCode}`);
  };

  const handleLeaveRoom = async () => {
    if (!user || !activeRoomCode) return;
    leavingExplicitlyRef.current = true;
    const code = activeRoomCode;
    setActiveRoomCode(null);
    setRoomRaw(null);
    setPrivateRaw(null);
    setChatMessages([]);
    prevAnnouncedCountRef.current = 0;
    window.history.replaceState({}, '', window.location.pathname);
    await leaveRoomInFirestore(code, user.uid).catch(() => undefined);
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

  const displayName = profile?.username || user.displayName || 'Player';
  const displayAvatar = profile?.avatarId || 'fox';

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

      {banner && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="rounded-2xl border-2 border-[#FFB800] bg-[#FFB800]/20 px-4 py-2.5 text-sm font-semibold text-[#1C1917] flex items-center justify-between gap-4">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-bold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {room && roomRaw ? (
        <>
          {room.phase === 'LOBBY' && (
            <LobbyView
              room={room}
              myUid={user.uid}
              chatMessages={chatMessages}
              onToggleReady={() => {
                const me = room.players.find((p) => p.uid === user.uid);
                return toggleReadyInFirestore(room.roomCode, user.uid, !me?.ready);
              }}
              onUpdateSettings={(word, maxPlayers) =>
                updateLobbySettingsInFirestore(
                  room.roomCode,
                  room.hostUid,
                  word,
                  maxPlayers,
                  room.players,
                  room.word
                )
              }
              onKickPlayer={(targetUid) => kickPlayerInFirestore(room.roomCode, targetUid)}
              onStartSetup={() => startBoardSetupInFirestore(room.roomCode, room.players, room.hostUid)}
              onSendChat={(text) =>
                sendRoomChatInFirestore(room.roomCode, user.uid, displayName, displayAvatar, text)
              }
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
                submitBoardInFirestore(room.roomCode, user.uid, roomRaw.roundNumber, room.gridSize, board)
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
              onAnnounceNumber={(number) => announceNumberInFirestore(room.roomCode, user.uid, number)}
              onEndTurn={() => endTurnInFirestore(room.roomCode, user.uid)}
              onToggleMark={async (cellIndex) => {
                await toggleMarkInFirestore(room.roomCode, user.uid, cellIndex, room.announcedNumbers);
                playTileMarkSound();
              }}
              onToggleLetter={async (slotIndex) => {
                await toggleLetterInFirestore(room.roomCode, user.uid, slotIndex, room.word.length);
                playLetterStrikeSound();
              }}
              onDeclareWinner={() => declareWinnerInFirestore(room.roomCode, user.uid, playersRaw)}
              onReact={(emoji) =>
                sendRoomReactionInFirestore(room.roomCode, user.uid, displayName, displayAvatar, emoji)
              }
              onSendChat={(text) =>
                sendRoomChatInFirestore(room.roomCode, user.uid, displayName, displayAvatar, text)
              }
              onAddFriend={handleAddFriend}
              addedFriends={addedFriends}
            />
          )}

          {room.phase === 'FINISHED' && (
            <VictoryModal
              room={room}
              myUid={user.uid}
              onPlayAgain={() =>
                resetToLobbyInFirestore(room.roomCode, room.hostUid, roomRaw.roundNumber, room.players)
              }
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
