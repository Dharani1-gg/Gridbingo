import { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Home, RotateCcw, Trophy, UserCheck } from 'lucide-react';
import type { PublicRoomState } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

interface VictoryModalProps {
  room: PublicRoomState;
  myUid: string;
  onPlayAgain: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onAddFriend: (friendUid: string) => Promise<void>;
  addedFriends: Set<string>;
}

export function VictoryModal({
  room,
  myUid,
  onPlayAgain,
  onLeaveRoom,
  onAddFriend,
  addedFriends,
}: VictoryModalProps) {
  const summary = room.finishedSummary;
  const isHost = room.hostUid === myUid;

  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    void confetti({
      particleCount: 90,
      spread: 75,
      origin: { y: 0.6 },
      colors: ['#FF5A5F', '#FFB800', '#10B981', '#FF7A00', '#0EA5E9'],
    });
  }, []);

  if (!summary) return null;

  const mins = Math.floor(summary.durationSeconds / 60);
  const secs = summary.durationSeconds % 60;

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="arcade-card rounded-3xl p-6 sm:p-8 space-y-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FFB800] border-2 border-[#292524] flex items-center justify-center">
            <Trophy className="w-6 h-6 text-[#1C1917]" />
          </div>
          <p className="text-xs font-semibold text-[#FF5A5F] tracking-wide uppercase">
            Player-Declared Victory · Word Complete
          </p>
          <PixelAvatar avatarId={summary.winnerAvatarId} size="xl" />
          <h1 className="font-pixel text-3xl sm:text-5xl font-bold text-[#1C1917]">
            {summary.winnerUsername} Wins!
          </h1>
          <p className="text-sm text-stone-600 font-mono-num">
            Word: <span className="font-bold text-[#1C1917]">{summary.word}</span> ({summary.gridSize}×{summary.gridSize})
            {' · '}
            {summary.participants.length} Players
            {' · '}
            {mins}m {secs}s
            {' · '}
            {summary.totalAnnouncements} Numbers Called
          </p>
        </div>

        {/* Final Rankings */}
        <div className="text-left space-y-2.5 pt-2 border-t border-[#E7DFC8]">
          <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Final Standings</h2>
          <div className="space-y-2">
            {summary.participants.map((p) => {
              const isSelf = p.uid === myUid;
              const isFriend = addedFriends.has(p.uid);
              return (
                <div
                  key={p.uid}
                  className={`rounded-2xl p-3 border-2 flex items-center justify-between gap-3 ${
                    p.rank === 1 ? 'bg-[#FFB800]/20 border-[#292524]' : 'bg-[#FFFBF2] border-[#E7DFC8]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-pixel text-xl font-bold text-[#1C1917] w-6 font-mono-num">
                      #{p.rank}
                    </span>
                    <PixelAvatar avatarId={p.avatarId} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1C1917] truncate">
                        {p.username}
                        {isSelf ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-stone-500 font-mono-num">
                        {p.lettersStruck} / {summary.word.length} letters struck
                      </p>
                    </div>
                  </div>

                  {!isSelf && !isFriend && (
                    <button
                      type="button"
                      onClick={() => void onAddFriend(p.uid)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E7DFC8] hover:border-[#10B981] text-xs font-bold text-stone-700 hover:text-[#10B981] bg-white cursor-pointer shrink-0"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Add Friend
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {isHost ? (
            <button
              type="button"
              onClick={() => void onPlayAgain()}
              className="arcade-btn w-full sm:w-auto bg-[#10B981] text-white font-bold px-6 py-3 rounded-xl flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again (Return to Lobby)
            </button>
          ) : (
            <div className="text-xs font-semibold text-stone-500 px-4 py-2">
              Waiting for host {room.players.find((p) => p.uid === room.hostUid)?.username || ''} to start next round...
            </div>
          )}

          <button
            type="button"
            onClick={() => void onLeaveRoom()}
            className="arcade-btn w-full sm:w-auto bg-[#FFFBF2] text-[#1C1917] font-bold px-6 py-3 rounded-xl flex items-center justify-center gap-2 text-sm cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Leave to Home
          </button>
        </div>
      </div>
    </main>
  );
}
