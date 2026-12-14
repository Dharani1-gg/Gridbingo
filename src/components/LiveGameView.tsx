import React, { useMemo, useState } from 'react';
import { Check, Crown, Megaphone, MessageSquare, Send, Trophy, UserCheck } from 'lucide-react';
import {
  REACTION_EMOJIS,
  type ChatMessageEvent,
  type EmojiReactionEvent,
  type PrivatePlayerState,
  type PublicRoomState,
} from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

interface LiveGameViewProps {
  room: PublicRoomState;
  privateState: PrivatePlayerState | null;
  myUid: string;
  reactions: EmojiReactionEvent[];
  chatMessages: ChatMessageEvent[];
  onAnnounceNumber: (num: number) => Promise<void>;
  onEndTurn: () => Promise<void>;
  onToggleMark: (cellIndex: number) => Promise<void>;
  onToggleLetter: (slotIndex: number) => Promise<void>;
  onDeclareWinner: () => Promise<void>;
  onReact: (emoji: string) => Promise<void>;
  onSendChat: (text: string) => Promise<void>;
  onAddFriend: (friendUid: string) => Promise<void>;
  addedFriends: Set<string>;
}

export function LiveGameView({
  room,
  privateState,
  myUid,
  reactions,
  chatMessages,
  onAnnounceNumber,
  onEndTurn,
  onToggleMark,
  onToggleLetter,
  onDeclareWinner,
  onReact,
  onSendChat,
  onAddFriend,
  addedFriends,
}: LiveGameViewProps) {
  const N = room.gridSize;
  const maxNum = N * N;
  const isMyTurn = room.currentTurnUid === myUid;
  const activePlayer = room.players.find((p) => p.uid === room.currentTurnUid);
  const announcedSet = useMemo(() => new Set(room.announcedNumbers), [room.announcedNumbers]);
  const markedSet = useMemo(() => new Set(privateState?.markedIndices ?? []), [privateState?.markedIndices]);
  const struckSet = useMemo(() => new Set(privateState?.struckLetterIndices ?? []), [privateState?.struckLetterIndices]);

  const [numberInput, setNumberInput] = useState('');
  const [chatText, setChatText] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const struckCount = struckSet.size;
  const allLettersStruck = struckCount === room.word.length;

  const availableNumbers = useMemo(() => {
    const list: number[] = [];
    for (let i = 1; i <= maxNum; i++) {
      if (!announcedSet.has(i)) list.push(i);
    }
    return list;
  }, [announcedSet, maxNum]);

  const handleAnnounce = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(numberInput.trim());
    if (!Number.isInteger(num) || num < 1 || num > maxNum) {
      setActionError(`Pick a whole number from 1 to ${maxNum}.`);
      return;
    }
    if (announcedSet.has(num)) {
      setActionError(`${num} has already been announced.`);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await onAnnounceNumber(num);
      setNumberInput('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not announce number.');
    } finally {
      setBusy(false);
    }
  };

  const handleDone = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await onEndTurn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not finish turn.');
    } finally {
      setBusy(false);
    }
  };

  const handleCellClick = async (cellIdx: number) => {
    setActionError(null);
    try {
      await onToggleMark(cellIdx);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Cannot mark that number yet.');
    }
  };

  const handleLetterClick = async (slotIdx: number) => {
    setActionError(null);
    try {
      await onToggleLetter(slotIdx);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update letter.');
    }
  };

  const handleDeclareWinner = async () => {
    if (!allLettersStruck) return;
    setBusy(true);
    setActionError(null);
    try {
      await onDeclareWinner();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not declare victory.');
    } finally {
      setBusy(false);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const text = chatText;
    setChatText('');
    try {
      await onSendChat(text);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not send chat message.');
    }
  };

  const lastAnnouncer = room.players.find((p) => p.uid === room.lastAnnouncedByUid);

  return (
    <main className="relative max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
      {/* Floating Emoji Reactions Overlay */}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center overflow-hidden h-56">
        <div className="relative w-full max-w-3xl h-full">
          {reactions.map((r, idx) => {
            const leftPct = 10 + ((idx * 19 + r.timestamp) % 80);
            return (
              <div
                key={r.id}
                style={{ left: `${leftPct}%` }}
                className="animate-float-reaction absolute bottom-0 flex flex-col items-center"
              >
                <span className="text-4xl drop-shadow-sm">{r.emoji}</span>
                <span className="text-[11px] font-bold bg-white/95 border border-[#292524] rounded-md px-1.5 py-0.5 text-[#1C1917] whitespace-nowrap">
                  {r.username}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top Arena Banner: Current Turn & Latest Announced Number */}
      <section className="arcade-card rounded-3xl p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {/* Turn Status */}
        <div className="lg:col-span-4 flex items-center gap-3">
          {activePlayer && <PixelAvatar avatarId={activePlayer.avatarId} size="md" />}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-stone-500">
              ROOM {room.roomCode} · {N}×{N} GRID
            </p>
            <h1 className="font-pixel text-xl sm:text-2xl font-bold text-[#1C1917] truncate">
              {isMyTurn ? 'YOUR TURN!' : `${activePlayer?.username || 'Player'}'s Turn`}
            </h1>
            <p className="text-xs font-semibold text-[#FF7A00]">
              {room.turnPhase === 'AWAITING_NUMBER'
                ? isMyTurn
                  ? 'Announce a number below'
                  : 'Choosing a number to call...'
                : isMyTurn
                  ? 'Tap DONE when ready to pass turn'
                  : 'Mark your board before turn ends'}
            </p>
          </div>
        </div>

        {/* Prominent Latest Number Callout */}
        <div className="lg:col-span-4 flex items-center justify-center gap-4 py-2 px-4 rounded-2xl bg-[#FAF5E8] border-2 border-[#292524]">
          <div className="text-center">
            <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">Latest Number</p>
            <p className="font-pixel text-4xl sm:text-5xl font-bold text-[#FF5A5F] font-mono-num leading-none mt-0.5">
              {room.lastAnnouncedNumber ?? '—'}
            </p>
          </div>
          <div className="text-xs text-stone-600 font-medium">
            {room.lastAnnouncedNumber !== null ? (
              <>
                <p>Called by {lastAnnouncer?.username || 'Player'}</p>
                <p className="font-mono-num text-stone-500 mt-0.5">
                  {room.announcedNumbers.length} / {maxNum} called
                </p>
              </>
            ) : (
              <p>Waiting for first call</p>
            )}
          </div>
        </div>

        {/* Turn Controls (Announce / DONE) */}
        <div className="lg:col-span-4 flex flex-col gap-2">
          {isMyTurn && room.turnPhase === 'AWAITING_NUMBER' && (
            <form onSubmit={handleAnnounce} className="flex gap-2">
              <input
                type="number"
                min={1}
                max={maxNum}
                value={numberInput}
                onChange={(e) => setNumberInput(e.target.value)}
                placeholder={`1–${maxNum}`}
                className="w-24 px-3 py-2.5 rounded-xl border-2 border-[#292524] bg-white font-mono-num font-bold text-center text-base outline-none"
              />
              <button
                type="submit"
                disabled={busy || !numberInput.trim()}
                className="arcade-btn flex-1 bg-[#FF5A5F] text-white font-bold px-4 py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Megaphone className="w-4 h-4" />
                Announce Number
              </button>
            </form>
          )}

          {isMyTurn && room.turnPhase === 'AWAITING_DONE' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDone()}
              className="arcade-btn w-full bg-[#10B981] text-white font-bold px-5 py-3 rounded-xl text-base flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check className="w-5 h-5" />
              DONE — Pass Turn
            </button>
          )}

          {!isMyTurn && (
            <div className="rounded-xl border border-[#E7DFC8] bg-[#FFFBF2] px-4 py-2.5 text-center text-xs font-semibold text-stone-600">
              {room.turnPhase === 'AWAITING_DONE'
                ? 'Spot and tap the called number on your grid!'
                : `Waiting for ${activePlayer?.username || 'current player'} to announce...`}
            </div>
          )}
        </div>
      </section>

      {actionError && (
        <div className="rounded-2xl border-2 border-[#FF5A5F] bg-[#FF5A5F]/10 px-4 py-2.5 text-sm font-semibold text-[#B91C1C]">
          {actionError}
        </div>
      )}

      {/* Main Play Space */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Center: Letter Tracker + Private Grid */}
        <section className="lg:col-span-8 space-y-5">
          {/* Manual Letter Tracker */}
          <div className="arcade-card rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Manual Letter Tracker</h2>
                <p className="text-xs text-stone-500">
                  Completed a row, column, or diagonal? Tap a letter to strike it out (tap again to undo).
                </p>
              </div>
              <span className="font-mono-num text-xs font-bold text-[#1C1917]">
                {struckCount} / {room.word.length} struck · {room.word.length - struckCount} remaining
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              {room.word.split('').map((letter, slotIdx) => {
                const isStruck = struckSet.has(slotIdx);
                return (
                  <button
                    key={`${letter}-${slotIdx}`}
                    type="button"
                    onClick={() => void handleLetterClick(slotIdx)}
                    className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 border-[#292524] font-pixel text-2xl font-bold transition-transform active:scale-95 cursor-pointer flex items-center justify-center ${
                      isStruck
                        ? 'bg-[#FF5A5F] text-white shadow-[0_2px_0_#292524]'
                        : 'bg-[#FFB800] text-[#1C1917] shadow-[0_3px_0_#292524] hover:-translate-y-0.5'
                    }`}
                    title={isStruck ? 'Tap to undo strike' : 'Tap to strike letter'}
                  >
                    <span className={isStruck ? 'line-through decoration-4 decoration-[#1C1917]' : ''}>{letter}</span>
                  </button>
                );
              })}

              {allLettersStruck && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeclareWinner()}
                  className="arcade-btn ml-auto bg-[#10B981] text-white font-pixel text-lg font-bold px-5 py-3 rounded-2xl flex items-center gap-2 cursor-pointer"
                >
                  <Trophy className="w-5 h-5" />
                  DECLARE WINNER!
                </button>
              )}
            </div>
          </div>

          {/* Quick Number Selector when it's your turn to announce */}
          {isMyTurn && room.turnPhase === 'AWAITING_NUMBER' && (
            <div className="arcade-card-soft rounded-3xl p-4 space-y-2">
              <p className="text-xs font-bold text-stone-600">
                Quick-Pick an Unannounced Number (or type above):
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {availableNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      setActionError(null);
                      void onAnnounceNumber(num)
                        .catch((err) => setActionError(err instanceof Error ? err.message : 'Failed'))
                        .finally(() => setBusy(false));
                    }}
                    className="min-w-[34px] h-8 px-2 rounded-lg border border-[#E7DFC8] hover:border-[#292524] hover:bg-[#FFB800]/30 bg-white font-mono-num text-xs font-bold text-[#1C1917] cursor-pointer"
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Private Personal Board */}
          <div className="arcade-card rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Your Private Number Grid</h2>
              <span className="font-mono-num text-xs font-semibold text-stone-500">
                {markedSet.size} / {maxNum} marked
              </span>
            </div>

            {privateState && privateState.board.length === maxNum ? (
              <div
                className="grid gap-1 sm:gap-2 mx-auto max-w-[580px]"
                style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))` }}
              >
                {privateState.board.map((num, cellIdx) => {
                  const isMarked = markedSet.has(cellIdx);
                  const isLastCalled = room.lastAnnouncedNumber === num;
                  const textSize =
                    N >= 9
                      ? 'text-[11px] sm:text-sm'
                      : N >= 7
                        ? 'text-xs sm:text-base'
                        : 'text-base sm:text-xl';

                  return (
                    <button
                      key={cellIdx}
                      type="button"
                      onClick={() => void handleCellClick(cellIdx)}
                      className={`aspect-square w-full rounded-lg sm:rounded-xl border-2 font-mono-num font-bold flex items-center justify-center transition-transform active:scale-95 cursor-pointer select-none ${textSize} ${
                        isMarked
                          ? 'bg-[#FF5A5F] border-[#292524] text-white line-through decoration-2 shadow-[0_2px_0_#292524]'
                          : isLastCalled
                            ? 'bg-[#FFF3C4] border-[#FF7A00] text-[#1C1917]'
                            : 'bg-[#FFFBF2] border-[#292524] text-[#1C1917] hover:bg-[#FAF5E8]'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-stone-500 py-8 text-center">Loading your private board...</p>
            )}
          </div>

          {/* Emoji Reactions Bar */}
          <div className="arcade-card-soft rounded-3xl p-4 space-y-2.5">
            <p className="text-xs font-semibold text-stone-500">Live Reactions</p>
            <div className="flex flex-wrap gap-2">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void onReact(emoji)}
                  className="w-10 h-10 rounded-xl border-2 border-[#E7DFC8] hover:border-[#292524] hover:scale-110 active:scale-95 bg-white text-xl flex items-center justify-center transition-transform cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Sidebar: Turn Queue, Announced Numbers, Chat */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Players & Turn Queue */}
          <div className="arcade-card rounded-3xl p-4 sm:p-5 space-y-3">
            <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Turn Order</h2>
            <div className="space-y-2">
              {room.turnOrder.map((uid, idx) => {
                const p = room.players.find((pl) => pl.uid === uid);
                if (!p) return null;
                const isTurn = room.currentTurnUid === uid;
                const isSelf = uid === myUid;
                const isFriend = addedFriends.has(uid);

                return (
                  <div
                    key={uid}
                    className={`rounded-2xl p-2.5 border-2 flex items-center justify-between gap-2 ${
                      isTurn ? 'bg-[#FFB800]/20 border-[#292524]' : 'bg-[#FFFBF2] border-[#E7DFC8]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-num text-xs font-bold text-stone-500 w-4">{idx + 1}</span>
                      <PixelAvatar avatarId={p.avatarId} size="xs" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <p className="text-xs sm:text-sm font-bold text-[#1C1917] truncate">
                            {p.username}
                            {isSelf ? ' (You)' : ''}
                          </p>
                          {p.isHost && <Crown className="w-3.5 h-3.5 text-[#FFB800] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-stone-500">
                          {isTurn ? 'Active Turn' : p.online ? 'Online' : 'Offline (Saved)'}
                        </p>
                      </div>
                    </div>

                    {!isSelf && !isFriend && (
                      <button
                        type="button"
                        onClick={() => void onAddFriend(uid)}
                        title="Add Friend"
                        className="p-1.5 rounded-lg border border-[#E7DFC8] hover:border-[#10B981] text-stone-600 hover:text-[#10B981] cursor-pointer shrink-0"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Previously Announced Numbers */}
          <div className="arcade-card rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Announced Numbers</h2>
              <span className="font-mono-num text-xs font-bold text-stone-500">
                {room.announcedNumbers.length} / {maxNum}
              </span>
            </div>
            {room.announcedNumbers.length === 0 ? (
              <p className="text-xs text-stone-400 py-2">No numbers announced yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {room.announcedNumbers.map((num, i) => (
                  <span
                    key={num}
                    className={`min-w-[32px] h-8 px-2 rounded-lg border font-mono-num text-xs font-bold flex items-center justify-center ${
                      i === room.announcedNumbers.length - 1
                        ? 'bg-[#FF5A5F] text-white border-[#292524]'
                        : 'bg-[#FAF5E8] text-[#1C1917] border-[#E7DFC8]'
                    }`}
                  >
                    {num}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Lightweight Chat */}
          <div className="arcade-card rounded-3xl p-4 sm:p-5 flex flex-col h-72">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E7DFC8]">
              <MessageSquare className="w-4 h-4 text-[#0EA5E9]" />
              <h2 className="font-pixel text-lg font-bold text-[#1C1917]">Room Chat</h2>
            </div>
            <div className="flex-1 overflow-y-auto py-2.5 space-y-2">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-stone-400 text-center py-6">Send a quick message to the room.</p>
              ) : (
                chatMessages.map((msg) => (
                  <div key={msg.id} className="text-xs leading-snug">
                    <span className="font-bold text-[#1C1917] mr-1.5">{msg.username}:</span>
                    <span className="text-stone-700 break-words">{msg.text}</span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleChatSubmit} className="pt-2 border-t border-[#E7DFC8] flex gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value.slice(0, 180))}
                placeholder="Type a message..."
                className="flex-1 px-3 py-1.5 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-xs bg-[#FFFBF2]"
              />
              <button
                type="submit"
                aria-label="Send chat"
                className="arcade-btn bg-[#FFB800] text-[#1C1917] px-3 py-1.5 rounded-xl cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </aside>
      </div>
    </main>
  );
}
