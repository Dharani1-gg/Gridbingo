import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Trash2, Trophy, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { addFriendByUid, fetchFriendsLeaderboard, removeFriend } from '../lib/firestoreService';
import type { UserProfileRecord } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

export function LeaderboardPage() {
  const { user, profile } = useAuth();
  const [rows, setRows] = useState<UserProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [friendUidInput, setFriendUidInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await fetchFriendsLeaderboard(user.uid);
      setRows(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !friendUidInput.trim()) return;
    setAdding(true);
    setError(null);
    setNotice(null);
    try {
      const added = await addFriendByUid(user.uid, friendUidInput);
      setNotice(`Added ${added.username} to your Friends Leaderboard!`);
      setFriendUidInput('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add friend.');
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (friendUid: string) => {
    if (!user) return;
    try {
      await removeFriend(user.uid, friendUid);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove friend.');
    }
  };

  const handleCopyId = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="arcade-card rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#FFB800]" />
            <h1 className="font-pixel text-3xl font-bold text-[#1C1917]">Friends Leaderboard</h1>
          </div>
          <p className="text-sm text-stone-600">
            Rankings update automatically from completed multiplayer matches. Share your Player ID to compare stats.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-[#FFFBF2] border-2 border-[#E7DFC8] rounded-2xl px-3.5 py-2 shrink-0">
          <div className="text-xs">
            <p className="text-stone-500 font-semibold">Your Player ID</p>
            <p className="font-mono-num font-bold text-[#1C1917] max-w-[160px] truncate">{profile?.uid || user?.uid}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyId()}
            className="p-2 rounded-xl border border-[#E7DFC8] hover:border-[#292524] bg-white cursor-pointer"
            title="Copy Player ID"
          >
            {copiedId ? <Check className="w-4 h-4 text-[#10B981]" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Add Friend Form */}
      <form onSubmit={handleAddFriend} className="arcade-card-soft rounded-3xl p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">Add Friend by Player ID</label>
          <input
            type="text"
            value={friendUidInput}
            onChange={(e) => setFriendUidInput(e.target.value)}
            placeholder="Paste your friend's Player ID..."
            className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm font-mono-num bg-white"
          />
        </div>
        <button
          type="submit"
          disabled={adding || !friendUidInput.trim()}
          className="arcade-btn bg-[#10B981] text-white font-bold px-5 py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <UserPlus className="w-4 h-4" />
          {adding ? 'Adding...' : 'Add Friend'}
        </button>
      </form>

      {error && <p className="text-sm font-semibold text-[#B91C1C] bg-[#FF5A5F]/10 rounded-2xl p-4">{error}</p>}
      {notice && <p className="text-sm font-semibold text-emerald-700 bg-emerald-50 rounded-2xl p-4">{notice}</p>}

      {/* Standings Table */}
      <div className="arcade-card rounded-3xl overflow-hidden">
        {loading ? (
          <p className="p-8 text-center text-sm text-stone-500">Loading leaderboard...</p>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-stone-500">No players found yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-[#E7DFC8] bg-[#FAF5E8] text-xs font-bold text-stone-600 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Rank</th>
                  <th className="py-3.5 px-4">Player</th>
                  <th className="py-3.5 px-4 text-right">Games</th>
                  <th className="py-3.5 px-4 text-right">Wins</th>
                  <th className="py-3.5 px-4 text-right">2nd</th>
                  <th className="py-3.5 px-4 text-right">Win %</th>
                  <th className="py-3.5 px-4 text-right">Streak</th>
                  <th className="py-3.5 px-4 text-right">Best Streak</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7DFC8] text-sm">
                {rows.map((row, idx) => {
                  const isSelf = row.uid === user?.uid;
                  const winRate = row.gamesPlayed > 0 ? Math.round((row.wins / row.gamesPlayed) * 100) : 0;
                  return (
                    <tr key={row.uid} className={isSelf ? 'bg-[#FFB800]/10' : 'bg-white'}>
                      <td className="py-3.5 px-4 font-pixel text-lg font-bold font-mono-num text-[#1C1917]">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <PixelAvatar avatarId={row.avatarId} size="sm" />
                          <span className="font-bold text-[#1C1917]">
                            {row.username}
                            {isSelf ? ' (You)' : ''}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-semibold">{row.gamesPlayed}</td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-bold text-[#FF5A5F]">{row.wins}</td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-stone-600">{row.secondPlace}</td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-semibold">{winRate}%</td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-[#10B981] font-bold">
                        {row.currentStreak}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-semibold">{row.bestStreak}</td>
                      <td className="py-3.5 px-4 text-right">
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => void handleRemove(row.uid)}
                            title="Remove friend"
                            className="p-1.5 rounded-lg text-stone-400 hover:text-[#FF5A5F] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
