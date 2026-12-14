import { useEffect, useState } from 'react';
import { Calendar, Clock, Hash, Trophy } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { fetchMatchHistory } from '../lib/firestoreService';
import type { MatchHistoryItem } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

export function HistoryPage() {
  const { user } = useAuth();
  const [matches, setMatches] = useState<MatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    fetchMatchHistory(user.uid)
      .then((list) => {
        if (active) setMatches(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load match history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="arcade-card rounded-3xl p-6 space-y-1">
        <h1 className="font-pixel text-3xl font-bold text-[#1C1917]">Previous Games</h1>
        <p className="text-sm text-stone-600">
          Complete history of every multiplayer GRIDBINGO match you played.
        </p>
      </div>

      {error && <p className="text-sm font-semibold text-[#B91C1C] bg-[#FF5A5F]/10 rounded-2xl p-4">{error}</p>}

      {loading ? (
        <div className="arcade-card-soft rounded-3xl p-8 text-center text-sm text-stone-500">
          Loading previous matches...
        </div>
      ) : matches.length === 0 ? (
        <div className="arcade-card-soft rounded-3xl p-10 text-center space-y-2">
          <p className="font-pixel text-xl font-bold text-[#1C1917]">No Completed Matches Yet</p>
          <p className="text-sm text-stone-500">
            Finish a multiplayer round with friends and your match record will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {matches.map((m) => {
            const mins = Math.floor(m.durationSeconds / 60);
            const secs = m.durationSeconds % 60;
            const iWon = m.winnerUid === user?.uid;

            return (
              <article key={m.matchId} className="arcade-card rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E7DFC8]">
                  <div className="flex items-center gap-3">
                    <PixelAvatar avatarId={m.winnerAvatarId} size="md" />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-pixel text-2xl font-bold text-[#1C1917] tracking-wider">{m.word}</span>
                        <span className="text-xs font-mono-num font-bold text-[#FF7A00]">
                          {m.gridSize}×{m.gridSize} Grid
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 font-mono-num">
                        Match ID: {m.matchId} · Room {m.roomCode}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-600 font-mono-num">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(m.endedAtMs).toLocaleString()}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {mins}m {secs}s
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Hash className="w-3.5 h-3.5" />
                      {m.totalAnnouncements} calls
                    </span>
                    <span className={`inline-flex items-center gap-1 font-bold ${iWon ? 'text-[#10B981]' : 'text-[#FF5A5F]'}`}>
                      <Trophy className="w-3.5 h-3.5" />
                      Winner: {m.winnerUsername}
                    </span>
                  </div>
                </div>

                {/* Participant Standings */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {m.participants.map((p) => (
                    <div
                      key={p.uid}
                      className="rounded-2xl border border-[#E7DFC8] bg-[#FFFBF2] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-pixel text-sm font-bold text-stone-500 font-mono-num">#{p.rank}</span>
                        <PixelAvatar avatarId={p.avatarId} size="xs" />
                        <span className="text-xs font-bold text-[#1C1917] truncate">
                          {p.username}
                          {p.uid === user?.uid ? ' (You)' : ''}
                        </span>
                      </div>
                      <span className="font-mono-num text-xs text-stone-600 shrink-0">
                        {p.lettersStruck}/{m.word.length}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
