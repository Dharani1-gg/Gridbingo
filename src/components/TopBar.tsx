import { Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PixelAvatar } from './PixelAvatar';

export type AppView = 'home' | 'leaderboard' | 'history' | 'profile';

interface TopBarProps {
  activeView: AppView;
  inRoom: boolean;
  soundMuted: boolean;
  onToggleMute: () => void;
  onNavigate: (view: AppView) => void;
  onQuickCreateRoom: () => void;
  onLeaveRoom: () => void;
}

export function TopBar({
  activeView,
  inRoom,
  soundMuted,
  onToggleMute,
  onNavigate,
  onQuickCreateRoom,
  onLeaveRoom,
}: TopBarProps) {
  const { profile } = useAuth();

  return (
    <header className="sticky top-0 z-30 bg-[#FFFBF2]/95 backdrop-blur-sm border-b-2 border-[#E7DFC8]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            if (!inRoom) onNavigate('home');
          }}
          className="font-pixel text-2xl font-bold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0 cursor-pointer"
        >
          GRIDBINGO
        </button>

        {/* Zone 2: Clean single-line nav links */}
        {!inRoom && (
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-stone-600">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className={`whitespace-nowrap shrink-0 hover:text-[#1C1917] transition-colors cursor-pointer ${
                activeView === 'home' ? 'text-[#FF5A5F] underline underline-offset-8 decoration-2' : ''
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className={`whitespace-nowrap shrink-0 hover:text-[#1C1917] transition-colors cursor-pointer ${
                activeView === 'leaderboard' ? 'text-[#FF5A5F] underline underline-offset-8 decoration-2' : ''
              }`}
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className={`whitespace-nowrap shrink-0 hover:text-[#1C1917] transition-colors cursor-pointer ${
                activeView === 'history' ? 'text-[#FF5A5F] underline underline-offset-8 decoration-2' : ''
              }`}
            >
              History
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className={`whitespace-nowrap shrink-0 hover:text-[#1C1917] transition-colors cursor-pointer flex items-center gap-2 ${
                activeView === 'profile' ? 'text-[#FF5A5F] underline underline-offset-8 decoration-2' : ''
              }`}
            >
              {profile && <PixelAvatar avatarId={profile.avatarId} size="xs" />}
              <span className="truncate max-w-[120px]">{profile?.username || 'Profile'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={soundMuted ? 'Unmute game sounds' : 'Mute game sounds'}
              className="text-stone-500 hover:text-[#1C1917] p-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              title={soundMuted ? 'Unmute SFX' : 'Mute SFX'}
            >
              {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </nav>
        )}

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {inRoom ? (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="arcade-btn bg-[#FFFBF2] text-[#1C1917] font-bold text-xs sm:text-sm px-4 py-2 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              Leave Room
            </button>
          ) : (
            <button
              type="button"
              onClick={onQuickCreateRoom}
              className="arcade-btn bg-[#FF5A5F] text-white font-bold text-xs sm:text-sm px-4 py-2 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Room
            </button>
          )}
        </div>
      </div>

      {/* Mobile Nav Strip */}
      {!inRoom && (
        <div className="md:hidden flex items-center justify-around border-t border-[#E7DFC8] px-2 py-1.5 text-xs font-semibold text-stone-600 bg-[#FFFBF2]">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={`px-2 py-1 whitespace-nowrap ${activeView === 'home' ? 'text-[#FF5A5F]' : ''}`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('leaderboard')}
            className={`px-2 py-1 whitespace-nowrap ${activeView === 'leaderboard' ? 'text-[#FF5A5F]' : ''}`}
          >
            Leaderboard
          </button>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className={`px-2 py-1 whitespace-nowrap ${activeView === 'history' ? 'text-[#FF5A5F]' : ''}`}
          >
            History
          </button>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className={`px-2 py-1 whitespace-nowrap ${activeView === 'profile' ? 'text-[#FF5A5F]' : ''}`}
          >
            Profile
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={soundMuted ? 'Unmute game sounds' : 'Mute game sounds'}
            className="p-1 text-stone-500"
          >
            {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      )}
    </header>
  );
}
