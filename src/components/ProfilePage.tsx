import React, { useEffect, useState } from 'react';
import { Check, Copy, LogOut, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { updateUserProfile } from '../lib/firestoreService';
import { CHARACTER_AVATARS, type AvatarId } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

export function ProfilePage() {
  const { user, profile, refreshProfile, logout } = useAuth();
  const [username, setUsername] = useState(profile?.username || '');
  const [avatarId, setAvatarId] = useState<AvatarId>(profile?.avatarId || 'fox');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setAvatarId(profile.avatarId);
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (username.trim().length < 2) {
      setError('Username must be at least 2 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      await updateUserProfile(user.uid, username, avatarId);
      await refreshProfile();
      setSavedNotice('Player profile updated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUid = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const winRate =
    profile && profile.gamesPlayed > 0 ? Math.round((profile.wins / profile.gamesPlayed) * 100) : 0;

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="arcade-card rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E7DFC8]">
          <div className="flex items-center gap-4">
            <PixelAvatar avatarId={avatarId} size="xl" />
            <div>
              <h1 className="font-pixel text-3xl font-bold text-[#1C1917]">{profile?.username || 'Player'}</h1>
              <p className="text-xs text-stone-500 mt-0.5">{user?.email}</p>
              <div className="flex items-center gap-2 mt-2">
                <span className="font-mono-num text-xs text-stone-600 bg-[#FFFBF2] border border-[#E7DFC8] rounded-lg px-2 py-1 max-w-[210px] truncate">
                  ID: {user?.uid}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyUid()}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#FF5A5F] hover:underline cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy ID'}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="arcade-btn bg-[#FFFBF2] text-[#1C1917] font-bold px-4 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 cursor-pointer self-start sm:self-center"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>

        {/* Career Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Games Played', value: profile?.gamesPlayed ?? 0 },
            { label: 'Total Wins', value: profile?.wins ?? 0 },
            { label: '2nd Place', value: profile?.secondPlace ?? 0 },
            { label: 'Win Rate', value: `${winRate}%` },
            { label: 'Best Streak', value: profile?.bestStreak ?? 0 },
          ].map((stat) => (
            <div key={stat.label} className="arcade-card-soft rounded-2xl p-3.5 text-center">
              <p className="font-pixel text-2xl font-bold text-[#1C1917] font-mono-num">{stat.value}</p>
              <p className="text-xs font-semibold text-stone-500 mt-0.5">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Edit Profile Form */}
        <form onSubmit={handleSave} className="space-y-5 pt-2">
          {error && <p className="text-sm font-semibold text-[#B91C1C] bg-[#FF5A5F]/10 rounded-xl p-3">{error}</p>}
          {savedNotice && <p className="text-sm font-semibold text-emerald-700 bg-emerald-50 rounded-xl p-3">{savedNotice}</p>}

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">Username</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full max-w-sm px-3.5 py-2.5 rounded-xl border-2 border-[#E7DFC8] focus:border-[#292524] outline-none text-sm font-semibold bg-[#FFFBF2]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-2">Choose Pixel Character</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {CHARACTER_AVATARS.map((char) => {
                const selected = avatarId === char.id;
                return (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => setAvatarId(char.id)}
                    className={`rounded-2xl p-3 border-2 flex flex-col items-center gap-2 transition-transform cursor-pointer ${
                      selected
                        ? 'border-[#FF5A5F] bg-[#FF5A5F]/10 scale-[1.02]'
                        : 'border-[#E7DFC8] bg-[#FFFBF2] hover:border-[#292524]'
                    }`}
                  >
                    <PixelAvatar avatarId={char.id} size="lg" />
                    <div className="text-center">
                      <p className="font-pixel text-sm font-bold text-[#1C1917] leading-tight">{char.name}</p>
                      <p className="text-[11px] text-stone-500">{char.tagline}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="arcade-btn bg-[#FF5A5F] text-white font-bold px-6 py-2.5 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>
    </main>
  );
}
