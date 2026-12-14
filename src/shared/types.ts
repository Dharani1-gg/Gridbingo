export type AvatarId = 'fox' | 'frog' | 'robot' | 'cat' | 'dino' | 'shiba';

export interface CharacterAvatar {
  id: AvatarId;
  name: string;
  tagline: string;
  image: string;
  accentHex: string;
}

export const CHARACTER_AVATARS: CharacterAvatar[] = [
  {
    id: 'fox',
    name: 'Blaze Fox',
    tagline: 'Visor Ace',
    image: '/src/assets/images/char_pixel_fox_1797264567369.jpg',
    accentHex: '#FF7A00',
  },
  {
    id: 'frog',
    name: 'Beat Frog',
    tagline: 'Lo-Fi Strategist',
    image: '/src/assets/images/char_pixel_frog_1797264567678.jpg',
    accentHex: '#10B981',
  },
  {
    id: 'robot',
    name: 'Bit Bot',
    tagline: 'Grid Calculator',
    image: '/src/assets/images/char_pixel_robot_1797264567983.jpg',
    accentHex: '#0EA5E9',
  },
  {
    id: 'cat',
    name: 'Star Cat',
    tagline: 'Lucky Striker',
    image: '/src/assets/images/char_pixel_cat_1797264568791.jpg',
    accentHex: '#FFB800',
  },
  {
    id: 'dino',
    name: 'Pixel Rex',
    tagline: 'Line Chaser',
    image: '/src/assets/images/char_pixel_dino_1797264568788.jpg',
    accentHex: '#FF5A5F',
  },
  {
    id: 'shiba',
    name: 'Astro Shiba',
    tagline: 'Orbit Captain',
    image: '/src/assets/images/char_pixel_shiba_1797264568866.jpg',
    accentHex: '#F97316',
  },
];

export const REACTION_EMOJIS = [
  '😂',
  '😭',
  '🔥',
  '👏',
  '😎',
  '🤯',
  '❤️',
  '💀',
  '🙌',
  '😱',
  '🤡',
  '🥳',
] as const;

export type RoomPhase = 'LOBBY' | 'BOARD_SETUP' | 'PLAYING' | 'FINISHED';
export type TurnPhase = 'AWAITING_NUMBER' | 'AWAITING_DONE';

export interface PublicPlayerView {
  uid: string;
  username: string;
  avatarId: AvatarId;
  isHost: boolean;
  ready: boolean;
  online: boolean;
  boardSubmitted: boolean;
  joinedAt: number;
}

export interface MatchParticipantRanking {
  uid: string;
  username: string;
  avatarId: AvatarId;
  lettersStruck: number;
  rank: number;
}

export interface FinishedMatchSummary {
  matchId: string;
  roomCode: string;
  word: string;
  gridSize: number;
  winnerUid: string;
  winnerUsername: string;
  winnerAvatarId: AvatarId;
  secondPlaceUid: string;
  participantUids: string[];
  participants: MatchParticipantRanking[];
  durationSeconds: number;
  totalAnnouncements: number;
  createdByUid: string;
}

export interface PublicRoomState {
  roomCode: string;
  phase: RoomPhase;
  roundNumber?: number;
  hostUid: string;
  maxPlayers: number;
  word: string;
  gridSize: number;
  players: PublicPlayerView[];
  turnOrder: string[];
  currentTurnIndex: number;
  currentTurnUid: string | null;
  turnPhase: TurnPhase;
  announcedNumbers: number[];
  lastAnnouncedNumber: number | null;
  lastAnnouncedByUid: string | null;
  matchId: string | null;
  matchStartedAt: number | null;
  endedAt: number | null;
  winnerUid: string | null;
  finishedSummary: FinishedMatchSummary | null;
}

export interface PrivatePlayerState {
  roomCode: string;
  board: number[];
  boardSubmitted: boolean;
  markedIndices: number[];
  struckLetterIndices: number[];
}

export interface EmojiReactionEvent {
  id: string;
  uid: string;
  username: string;
  avatarId: AvatarId;
  emoji: string;
  timestamp: number;
}

export interface ChatMessageEvent {
  id: string;
  uid: string;
  username: string;
  avatarId: AvatarId;
  text: string;
  timestamp: number;
}

export interface UserProfileRecord {
  uid: string;
  username: string;
  avatarId: AvatarId;
  gamesPlayed: number;
  wins: number;
  secondPlace: number;
  currentStreak: number;
  bestStreak: number;
  lastMatchId: string;
}

export interface FriendRecord {
  friendUid: string;
  username: string;
  avatarId: AvatarId;
}

export interface MatchHistoryItem {
  matchId: string;
  roomCode: string;
  word: string;
  gridSize: number;
  winnerUid: string;
  winnerUsername: string;
  winnerAvatarId: AvatarId;
  secondPlaceUid: string;
  participantUids: string[];
  participants: MatchParticipantRanking[];
  durationSeconds: number;
  totalAnnouncements: number;
  createdByUid: string;
  createdAtMs: number;
  endedAtMs: number;
}
