import React, { useState } from 'react';
import { Check, Copy, Crown, Play, Send, Share2, UserCheck, UserMinus } from 'lucide-react';
import type { ChatMessageEvent, PublicRoomState } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

interface LobbyViewProps {
  room: PublicRoomState;
  myUid: string;
  chatMessages: ChatMessageEvent[];
  onToggleReady: () => Promise<void>;
  onUpdateSettings: (word: string, maxPlayers: number) => Promise<void>;
  onKickPlayer: (targetUid: string) => Promise<void>;
  onStartSetup: () => Promise<void>;
  onSendChat: (text: string) => Promise<void>;
  onAddFriend: (friendUid: string) => Promise<void>;
  addedFriends: Set<string>;
}

export function LobbyView({
  room,
  myUid,
  chatMessages,
  onToggleReady,
  onUpdateSettings,
  onKickPlayer,
  onStartSetup,
  onSendChat,
  onAddFriend,
  addedFriends,
}: LobbyViewProps) {
  const isHost = room.hostUid === myUid;
  const me = room.players.find((p) => p.uid === myUid);

  const [wordDraft, setWordDraft] = useState(room.word);
  const [maxPlayersDraft, setMaxPlayersDraft] = useState(room.maxPlayers);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [chatText, setChatText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cleanWordDraft = wordDraft.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10);
  const allReady = room.players.length >= 2 && room.players.every((p) => p.ready || p.uid === room.hostUid);

  const copyText = async (type: 'code' | 'link') => {
    const url = `${window.location.origin}?room=${room.roomCode}`;
    try {
      await navigator.clipboard.writeText(type === 'code' ? room.roomCode : url);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      setError('Copy failed — copy the code manually from the screen.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanWordDraft.length < 3 || cleanWordDraft.length > 10) {
      setError('Word must be 3 to 10 alphabetic letters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onUpdateSettings(cleanWordDraft, maxPlayersDraft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    setBusy(true);
    setError(null);
    try {
      await onStartSetup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot start match yet.');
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
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Room Header Banner */}
      <section className="arcade-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-stone-500">PRIVATE ROOM LOBBY · {room.players.length}/{room.maxPlayers} PLAYERS</p>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-pixel text-3xl sm:text-4xl font-bold tracking-widest text-[#FF5A5F]">
              {room.roomCode}
            </span>
            <button
              type="button"
              onClick={() => void copyText('code')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#E7DFC8] hover:border-[#292524] text-xs font-bold bg-[#FFFBF2] cursor-pointer"
            >
              {copiedType === 'code' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedType === 'code' ? 'Copied Code' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={() => void copyText('link')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#E7DFC8] hover:border-[#292524] text-xs font-bold bg-[#FFFBF2] cursor-pointer"
            >
              {copiedType === 'link' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedType === 'link' ? 'Copied Invite Link' : 'Copy Invite Link'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {!isHost && (
            <button
              type="button"
              onClick={() => void onToggleReady()}
              className={`arcade-btn px-5 py-2.5 rounded-xl font-bold text-sm cursor-pointer ${
                me?.ready ? 'bg-[#10B981] text-white' : 'bg-[#FFB800] text-[#1C1917]'
              }`}
            >
              {me?.ready ? 'Ready! (Tap to Undo)' : 'Mark as Ready'}
            </button>
          )}
          {isHost && (
            <button
              type="button"
              disabled={!allReady || busy}
              onClick={() => void handleStart()}
              className="arcade-btn bg-[#FF5A5F] text-white font-bold px-6 py-2.5 rounded-xl flex items-center gap-2 text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4" />
              {allReady ? 'Start Board Setup' : 'Waiting for Ready...'}
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border-2 border-[#FF5A5F] bg-[#FF5A5F]/10 px-4 py-3 text-sm font-semibold text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Custom Word Selection + Players List */}
        <div className="lg:col-span-8 space-y-6">
          {/* Custom Word Card */}
          <div className="arcade-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="font-pixel text-2xl font-bold text-[#1C1917]">Custom Match Word</h2>
                <p className="text-xs text-stone-500">
                  {isHost
                    ? 'Enter 3 to 10 letters. Changing the word resets other players’ ready status.'
                    : 'Confirm the selected word below before marking yourself Ready.'}
                </p>
              </div>
              <span className="font-mono-num text-sm font-bold text-[#FF7A00]">
                {room.gridSize} × {room.gridSize} · {room.gridSize * room.gridSize} cells
              </span>
            </div>

            {/* Active Word Letter Slots */}
            <div className="flex flex-wrap gap-2 py-2">
              {room.word.split('').map((letter, idx) => (
                <div
                  key={`${letter}-${idx}`}
                  className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl border-2 border-[#292524] bg-[#FFB800] flex flex-col items-center justify-center shadow-[0_2px_0_#292524]"
                >
                  <span className="font-pixel text-xl font-bold text-[#1C1917] leading-none">{letter}</span>
                  <span className="text-[10px] font-mono-num text-stone-700 leading-none mt-0.5">#{idx + 1}</span>
                </div>
              ))}
            </div>

            {isHost && (
              <form onSubmit={handleSaveSettings} className="pt-3 border-t border-[#E7DFC8] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Update Word (A–Z)</label>
                  <input
                    type="text"
                    value={wordDraft}
                    onChange={(e) => setWordDraft(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10))}
                    maxLength={10}
                    placeholder="SUCCESS"
                    className="w-full px-3.5 py-2 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none font-pixel text-lg tracking-widest uppercase bg-[#FFFBF2]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Player Limit</label>
                  <select
                    value={maxPlayersDraft}
                    onChange={(e) => setMaxPlayersDraft(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm font-semibold bg-[#FFFBF2]"
                  >
                    {[2, 3, 4, 5, 6, 8, 10, 12]
                      .filter((n) => n >= room.players.length)
                      .map((n) => (
                        <option key={n} value={n}>
                          Max {n}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={busy || cleanWordDraft.length < 3}
                    className="arcade-btn w-full bg-[#292524] text-white font-bold py-2 px-4 rounded-xl text-sm cursor-pointer disabled:opacity-50"
                  >
                    Apply Word
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Players Roster */}
          <div className="arcade-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-pixel text-2xl font-bold text-[#1C1917]">Players in Lobby</h2>
              <span className="text-xs font-semibold text-stone-500">Minimum 2 players to start</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {room.players.map((p) => {
                const isSelf = p.uid === myUid;
                const isFriend = addedFriends.has(p.uid);
                return (
                  <div
                    key={p.uid}
                    className="arcade-card-soft rounded-2xl p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PixelAvatar avatarId={p.avatarId} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-bold text-[#1C1917] truncate">
                            {p.username}
                            {isSelf ? ' (You)' : ''}
                          </p>
                          {p.isHost && (
                            <span title="Room Host">
                              <Crown className="w-4 h-4 text-[#FFB800] shrink-0" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-500">
                          <span className={p.online ? 'text-[#10B981] font-semibold' : 'text-stone-400'}>
                            {p.online ? 'Online' : 'Offline'}
                          </span>
                          {' · '}
                          <span className={p.ready || p.isHost ? 'text-[#1C1917] font-semibold' : 'text-[#FF7A00]'}>
                            {p.isHost ? 'Host' : p.ready ? 'Ready' : 'Not Ready'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isSelf && !isFriend && (
                        <button
                          type="button"
                          onClick={() => void onAddFriend(p.uid)}
                          title="Add Friend"
                          className="p-2 rounded-lg border border-[#E7DFC8] hover:border-[#10B981] text-stone-600 hover:text-[#10B981] cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                        </button>
                      )}
                      {isHost && !isSelf && (
                        <button
                          type="button"
                          onClick={() => void onKickPlayer(p.uid)}
                          title="Remove Player"
                          className="p-2 rounded-lg border border-[#E7DFC8] hover:border-[#FF5A5F] text-stone-500 hover:text-[#FF5A5F] cursor-pointer"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Lobby Chat */}
        <div className="lg:col-span-4 arcade-card rounded-3xl p-5 flex flex-col h-[420px] lg:h-auto lg:min-h-[460px]">
          <h2 className="font-pixel text-xl font-bold text-[#1C1917] pb-3 border-b border-[#E7DFC8]">Lobby Chat</h2>
          <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
            {chatMessages.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-8">
                Coordinate your custom word with friends here.
              </p>
            ) : (
              chatMessages.map((msg) => (
                <div key={msg.id} className="flex items-start gap-2.5">
                  <PixelAvatar avatarId={msg.avatarId} size="xs" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#1C1917]">{msg.username}</p>
                    <p className="text-sm text-stone-700 break-words">{msg.text}</p>
                  </div>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleChatSubmit} className="pt-3 border-t border-[#E7DFC8] flex gap-2">
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value.slice(0, 180))}
              placeholder="Say hello..."
              className="flex-1 px-3 py-2 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm bg-[#FFFBF2]"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="arcade-btn bg-[#FFB800] text-[#1C1917] px-3.5 py-2 rounded-xl cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
