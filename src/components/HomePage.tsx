import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckSquare, DoorOpen, Grid3X3, Hash, Plus, Trophy, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { fetchFriendsLeaderboard, fetchMatchHistory } from '../lib/firestoreService';
import { CHARACTER_AVATARS, type MatchHistoryItem, type UserProfileRecord } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';
import type { AppView } from './TopBar';

interface HomePageProps {
  initialJoinCode?: string;
  onCreateRoom: (word: string, maxPlayers: number) => Promise<void>;
  onJoinRoom: (roomCode: string, usernameOverride?: string) => Promise<void>;
  onNavigate: (view: AppView) => void;
}

export function HomePage({ initialJoinCode = '', onCreateRoom, onJoinRoom, onNavigate }: HomePageProps) {
  const { user, profile } = useAuth();
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [joinUsername, setJoinUsername] = useState(profile?.username || '');
  const [createWord, setCreateWord] = useState('DREAM');
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [busyMode, setBusyMode] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [topFriends, setTopFriends] = useState<UserProfileRecord[]>([]);
  const [recentGames, setRecentGames] = useState<MatchHistoryItem[]>([]);
  const [loadingSide, setLoadingSide] = useState(true);

  useEffect(() => {
    if (profile?.username && !joinUsername) {
      setJoinUsername(profile.username);
    }
  }, [profile?.username, joinUsername]);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
    }
  }, [initialJoinCode]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingSide(true);
    Promise.all([
      fetchFriendsLeaderboard(user.uid).catch(() => []),
      fetchMatchHistory(user.uid).catch(() => []),
    ]).then(([leaders, history]) => {
      if (!active) return;
      setTopFriends(leaders.slice(0, 4));
      setRecentGames(history.slice(0, 3));
      setLoadingSide(false);
    });
    return () => {
      active = false;
    };
  }, [user]);

  const cleanWord = createWord.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10);
  const previewGridSize = cleanWord.length >= 3 ? cleanWord.length : 5;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanWord.length < 3 || cleanWord.length > 10) {
      setError('Enter a word with 3 to 10 alphabetic letters.');
      return;
    }
    setBusyMode('create');
    setError(null);
    try {
      await onCreateRoom(cleanWord, maxPlayers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create room.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,8}$/.test(cleanedCode)) {
      setError('Enter a valid 6-character room code.');
      return;
    }
    setBusyMode('join');
    setError(null);
    try {
      await onJoinRoom(cleanedCode, joinUsername.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Title, Create & Join Action Decks */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-wide text-[#FF7A00]">
              PAPER &amp; PEN CLASSIC · REIMAGINED IN PIXEL STYLE
            </p>
            <h1 className="font-pixel text-4xl sm:text-5xl lg:text-6xl font-bold text-[#1C1917] leading-[1.05] text-balance">
              Your Grid. Your Strategy. Your Game.
            </h1>
            <p className="text-base text-stone-600 max-w-xl leading-relaxed">
              Gather friends in a private room, agree on any 3 to 10 letter word, hand-place every number on your own
              secret grid, and strike lines together in real time.
            </p>
          </div>

          {error && (
            <div className="rounded-2xl border-2 border-[#FF5A5F] bg-[#FF5A5F]/10 px-4 py-3 text-sm font-semibold text-[#B91C1C]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Create Room Card */}
            <form onSubmit={handleCreate} className="arcade-card rounded-3xl p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Create Private Room</h2>
                  <Plus className="w-5 h-5 text-[#FF5A5F]" />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Starter Word (3–10 letters)</label>
                  <input
                    type="text"
                    value={createWord}
                    onChange={(e) => setCreateWord(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10))}
                    placeholder="DREAM"
                    maxLength={10}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none font-pixel text-lg tracking-widest uppercase bg-[#FFFBF2]"
                  />
                  <p className="text-xs text-stone-500 mt-1 font-mono-num">
                    {cleanWord.length >= 3
                      ? `${cleanWord.length}×${cleanWord.length} grid · ${cleanWord.length * cleanWord.length} numbers`
                      : `Enter at least 3 letters (e.g. DREAM = 5×5)`}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Max Players</label>
                  <select
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm font-semibold bg-[#FFFBF2]"
                  >
                    {[2, 3, 4, 5, 6, 8, 10, 12].map((count) => (
                      <option key={count} value={count}>
                        Up to {count} Players
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={busyMode !== null}
                className="arcade-btn w-full bg-[#FF5A5F] text-white font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {busyMode === 'create' ? 'Creating Room...' : 'Create Room'}
              </button>
            </form>

            {/* Join Room Card */}
            <form onSubmit={handleJoin} className="arcade-card rounded-3xl p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Join Friend&apos;s Room</h2>
                  <DoorOpen className="w-5 h-5 text-[#10B981]" />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Room Code</label>
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                    placeholder="ABC123"
                    maxLength={8}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none font-pixel text-lg tracking-widest uppercase bg-[#FFFBF2]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Display Name in Room</label>
                  <input
                    type="text"
                    value={joinUsername}
                    onChange={(e) => setJoinUsername(e.target.value.slice(0, 24))}
                    placeholder={profile?.username || 'Your nickname'}
                    maxLength={24}
                    className="w-full px-3 py-2 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm font-medium bg-[#FFFBF2]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busyMode !== null}
                className="arcade-btn w-full bg-[#10B981] text-white font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-60"
              >
                <ArrowRight className="w-4 h-4" />
                {busyMode === 'join' ? 'Joining Room...' : 'Join Room'}
              </button>
            </form>
          </div>
        </div>

        {/* Right: Interactive Pixel Grid Preview & Crew */}
        <div className="lg:col-span-5 arcade-card rounded-3xl p-6 flex flex-col justify-between gap-6 bg-white">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-stone-500">LIVE WORD PREVIEW</p>
              <p className="font-pixel text-2xl font-bold text-[#1C1917] tracking-widest">
                {cleanWord.length >= 3 ? cleanWord : 'DREAM'}
              </p>
            </div>
            <span className="font-mono-num text-sm font-bold text-[#FF7A00]">
              {previewGridSize} × {previewGridSize}
            </span>
          </div>

          {/* Letter slots preview */}
          <div className="flex flex-wrap gap-1.5">
            {(cleanWord.length >= 3 ? cleanWord : 'DREAM').split('').map((ch, idx) => (
              <div
                key={`${ch}-${idx}`}
                className="w-9 h-9 rounded-lg border-2 border-[#292524] bg-[#FFB800] flex items-center justify-center font-pixel text-lg font-bold text-[#1C1917]"
              >
                {ch}
              </div>
            ))}
          </div>

          {/* Mini illustrative grid */}
          <div
            className="grid gap-1.5 p-3 rounded-2xl bg-[#FAF5E8] border border-[#E7DFC8]"
            style={{ gridTemplateColumns: `repeat(${Math.min(previewGridSize, 6)}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: Math.min(previewGridSize, 6) * Math.min(previewGridSize, 6) }).map((_, i) => {
              const sampleMarked = i === 0 || i === 1 || i === 2 || i === 3 || i === 4;
              return (
                <div
                  key={i}
                  className={`aspect-square rounded-lg border flex items-center justify-center font-mono-num text-xs font-bold ${
                    sampleMarked
                      ? 'bg-[#FF5A5F] text-white border-[#292524] line-through'
                      : 'bg-white text-stone-400 border-[#E7DFC8]'
                  }`}
                >
                  {sampleMarked ? i + 7 : '?'}
                </div>
              );
            })}
          </div>

          {/* Pixel character crew */}
          <div className="flex items-center justify-between pt-2 border-t border-[#E7DFC8]">
            <div className="flex -space-x-2">
              {CHARACTER_AVATARS.map((c) => (
                <PixelAvatar key={c.id} avatarId={c.id} size="sm" />
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="text-xs font-bold text-[#FF5A5F] hover:underline cursor-pointer"
            >
              Switch Character →
            </button>
          </div>
        </div>
      </section>

      {/* How To Play Illustrated Guide */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-pixel text-2xl sm:text-3xl font-bold text-[#1C1917]">How to Play GRIDBINGO</h2>
          <span className="text-xs font-semibold text-stone-500">4 SIMPLE STEPS · ZERO AUTO-MARKING</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="arcade-card-soft rounded-3xl p-5 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#FFB800]/25 border-2 border-[#292524] flex items-center justify-center">
              <Hash className="w-5 h-5 text-[#1C1917]" />
            </div>
            <h3 className="font-pixel text-lg font-bold text-[#1C1917]">1. Pick Any Word</h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              The host chooses a 3 to 10 letter word. DREAM creates a 5×5 grid; SUCCESS creates a 7×7 grid with seven
              independent letter slots.
            </p>
          </div>

          <div className="arcade-card-soft rounded-3xl p-5 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#FF7A00]/20 border-2 border-[#292524] flex items-center justify-center">
              <Grid3X3 className="w-5 h-5 text-[#1C1917]" />
            </div>
            <h3 className="font-pixel text-lg font-bold text-[#1C1917]">2. Fill Your Secret Grid</h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Every player manually arranges numbers 1 to N² in their own cells. Your layout stays completely private from
              everyone else.
            </p>
          </div>

          <div className="arcade-card-soft rounded-3xl p-5 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#10B981]/20 border-2 border-[#292524] flex items-center justify-center">
              <CheckSquare className="w-5 h-5 text-[#1C1917]" />
            </div>
            <h3 className="font-pixel text-lg font-bold text-[#1C1917]">3. Announce &amp; Mark</h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Take turns announcing one number, then click DONE when ready. Spot and tap called numbers on your own
              board manually.
            </p>
          </div>

          <div className="arcade-card-soft rounded-3xl p-5 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#FF5A5F]/20 border-2 border-[#292524] flex items-center justify-center">
              <Trophy className="w-5 h-5 text-[#1C1917]" />
            </div>
            <h3 className="font-pixel text-lg font-bold text-[#1C1917]">4. Strike &amp; Declare</h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Spot completed rows, columns, or diagonals yourself and tap letters to strike them out. Strike every letter
              and hit Declare Winner!
            </p>
          </div>
        </div>
      </section>

      {/* Friends Leaderboard & Recent Games */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Friends Leaderboard Preview */}
        <div className="arcade-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-[#FF7A00]" />
              <h2 className="font-pixel text-2xl font-bold text-[#1C1917]">Friends Leaderboard</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="text-xs font-bold text-[#FF5A5F] hover:underline cursor-pointer"
            >
              View All →
            </button>
          </div>

          {loadingSide ? (
            <p className="text-sm text-stone-500 py-4">Loading leaderboard...</p>
          ) : topFriends.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-stone-600">Play matches and add friends to climb the board.</p>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="text-xs font-bold text-[#10B981] hover:underline cursor-pointer"
              >
                Add a Friend by ID
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E7DFC8]">
              {topFriends.map((player, index) => {
                const winPct =
                  player.gamesPlayed > 0 ? Math.round((player.wins / player.gamesPlayed) * 100) : 0;
                return (
                  <div key={player.uid} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-pixel text-lg font-bold text-stone-400 w-5 font-mono-num">
                        #{index + 1}
                      </span>
                      <PixelAvatar avatarId={player.avatarId} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#1C1917] truncate">
                          {player.username}
                          {player.uid === user?.uid ? ' (You)' : ''}
                        </p>
                        <p className="text-xs text-stone-500 font-mono-num">
                          {player.gamesPlayed} games · {winPct}% win rate
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-pixel text-lg font-bold text-[#FF5A5F] font-mono-num">{player.wins} W</p>
                      <p className="text-xs text-stone-500 font-mono-num">{player.currentStreak} streak</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Games Preview */}
        <div className="arcade-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-[#FFB800]" />
              <h2 className="font-pixel text-2xl font-bold text-[#1C1917]">Recent Games</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-bold text-[#FF5A5F] hover:underline cursor-pointer"
            >
              Full History →
            </button>
          </div>

          {loadingSide ? (
            <p className="text-sm text-stone-500 py-4">Loading recent matches...</p>
          ) : recentGames.length === 0 ? (
            <div className="py-6 text-center space-y-1">
              <p className="text-sm text-stone-600">No completed matches yet.</p>
              <p className="text-xs text-stone-500">Create or join a room above to play your first round!</p>
            </div>
          ) : (
            <div className="divide-y divide-[#E7DFC8]">
              {recentGames.map((match) => (
                <div key={match.matchId} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PixelAvatar avatarId={match.winnerAvatarId} size="sm" />
                    <div className="min-w-0">
                      <p className="font-pixel text-base font-bold text-[#1C1917] tracking-wider">
                        {match.word} · {match.gridSize}×{match.gridSize}
                      </p>
                      <p className="text-xs text-stone-500 truncate">
                        Winner: {match.winnerUsername} · {match.participants.length} players
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono-num text-xs text-stone-500">
                    <p>{Math.floor(match.durationSeconds / 60)}m {match.durationSeconds % 60}s</p>
                    <p>{new Date(match.endedAtMs).toLocaleDateString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
