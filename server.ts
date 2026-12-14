import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Server as SocketIOServer } from 'socket.io';
import type {
  AvatarId,
  ChatMessageEvent,
  EmojiReactionEvent,
  FinishedMatchSummary,
  MatchParticipantRanking,
  PrivatePlayerState,
  PublicPlayerView,
  PublicRoomState,
  RoomPhase,
  TurnPhase,
} from './src/shared/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const VALID_AVATARS = new Set<AvatarId>(['fox', 'frog', 'robot', 'cat', 'dino', 'shiba']);
const ALLOWED_EMOJIS = new Set<string>([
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
]);

// Load Firebase projectId from firebase-applet-config.json (verifyIdToken requires no IAM)
const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(configPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  } catch (err) {
    console.error('Failed to parse firebase-applet-config.json:', err);
  }
}

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;

interface ServerPlayer {
  uid: string;
  username: string;
  avatarId: AvatarId;
  ready: boolean;
  online: boolean;
  socketId: string | null;
  joinedAt: number;
  lastSeenAt: number;
  board: number[];
  boardSubmitted: boolean;
  markedIndices: number[];
  struckLetterIndices: number[];
}

interface ServerRoom {
  roomCode: string;
  phase: RoomPhase;
  hostUid: string;
  maxPlayers: number;
  word: string;
  gridSize: number;
  players: Map<string, ServerPlayer>;
  turnOrder: string[];
  currentTurnIndex: number;
  turnPhase: TurnPhase;
  announcedNumbers: number[];
  lastAnnouncedNumber: number | null;
  lastAnnouncedByUid: string | null;
  matchId: string | null;
  matchStartedAt: number | null;
  endedAt: number | null;
  winnerUid: string | null;
  finishedSummary: FinishedMatchSummary | null;
  chatHistory: ChatMessageEvent[];
  createdAt: number;
  updatedAt: number;
}

interface PersistedRoom {
  roomCode: string;
  phase: RoomPhase;
  hostUid: string;
  maxPlayers: number;
  word: string;
  gridSize: number;
  players: ServerPlayer[];
  turnOrder: string[];
  currentTurnIndex: number;
  turnPhase: TurnPhase;
  announcedNumbers: number[];
  lastAnnouncedNumber: number | null;
  lastAnnouncedByUid: string | null;
  matchId: string | null;
  matchStartedAt: number | null;
  endedAt: number | null;
  winnerUid: string | null;
  finishedSummary: FinishedMatchSummary | null;
  chatHistory: ChatMessageEvent[];
  createdAt: number;
  updatedAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ROOMS_SNAPSHOT_PATH = path.resolve(DATA_DIR, 'rooms-snapshot.json');
const rooms = new Map<string, ServerRoom>();
const hostTransferTimers = new Map<string, ReturnType<typeof setTimeout>>();
const rateLimitMap = new Map<string, number[]>();

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSaveRooms() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const serialized: PersistedRoom[] = Array.from(rooms.values()).map((room) => ({
        ...room,
        players: Array.from(room.players.values()).map((p) => ({
          ...p,
          online: false,
          socketId: null,
        })),
      }));
      fs.writeFileSync(ROOMS_SNAPSHOT_PATH, JSON.stringify(serialized), 'utf8');
    } catch (err) {
      console.error('Failed to persist room snapshot:', err);
    }
  }, 300);
}

function loadRoomsSnapshot() {
  try {
    if (!fs.existsSync(ROOMS_SNAPSHOT_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(ROOMS_SNAPSHOT_PATH, 'utf8')) as PersistedRoom[];
    const cutoff = Date.now() - 1000 * 60 * 60 * 12; // 12h TTL
    for (const item of raw) {
      if (item.updatedAt < cutoff) continue;
      const playersMap = new Map<string, ServerPlayer>();
      for (const p of item.players) {
        playersMap.set(p.uid, { ...p, online: false, socketId: null });
      }
      rooms.set(item.roomCode, {
        ...item,
        players: playersMap,
      });
    }
  } catch (err) {
    console.error('Failed to restore room snapshot:', err);
  }
}

loadRoomsSnapshot();

function sanitizeUsername(name: unknown): string {
  if (typeof name !== 'string') return 'Player';
  const cleaned = name.trim().replace(/[^a-zA-Z0-9_ .-]/g, '').slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'Player';
}

function sanitizeAvatar(avatar: unknown): AvatarId {
  if (typeof avatar === 'string' && VALID_AVATARS.has(avatar as AvatarId)) {
    return avatar as AvatarId;
  }
  return 'fox';
}

function normalizeWord(word: unknown): { ok: true; word: string } | { ok: false; error: string } {
  if (typeof word !== 'string') {
    return { ok: false, error: 'Word must be text.' };
  }
  const cleaned = word.trim().toUpperCase();
  if (!/^[A-Z]+$/.test(cleaned)) {
    return { ok: false, error: 'Word must contain only alphabetic letters (A-Z).' };
  }
  if (cleaned.length < 3 || cleaned.length > 10) {
    return { ok: false, error: 'Word must be between 3 and 10 letters.' };
  }
  return { ok: true, word: cleaned };
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function validateBoard(board: unknown, gridSize: number): { ok: true; values: number[] } | { ok: false; error: string } {
  const totalCells = gridSize * gridSize;
  if (!Array.isArray(board) || board.length !== totalCells) {
    return { ok: false, error: `Board must contain exactly ${totalCells} cells.` };
  }
  const seen = new Set<number>();
  const values: number[] = [];
  for (let i = 0; i < board.length; i++) {
    const val = Number(board[i]);
    if (!Number.isInteger(val) || val < 1 || val > totalCells) {
      return { ok: false, error: `Every cell must be a whole number from 1 to ${totalCells}.` };
    }
    if (seen.has(val)) {
      return { ok: false, error: `Duplicate number ${val} found. Every number 1 to ${totalCells} must appear once.` };
    }
    seen.add(val);
    values.push(val);
  }
  if (seen.size !== totalCells) {
    return { ok: false, error: `Board is missing numbers. Include every number from 1 to ${totalCells}.` };
  }
  return { ok: true, values };
}

function toPublicRoomState(room: ServerRoom): PublicRoomState {
  const players: PublicPlayerView[] = Array.from(room.players.values())
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({
      uid: p.uid,
      username: p.username,
      avatarId: p.avatarId,
      isHost: p.uid === room.hostUid,
      ready: p.ready,
      online: p.online,
      boardSubmitted: p.boardSubmitted,
      joinedAt: p.joinedAt,
    }));

  const currentTurnUid =
    room.phase === 'PLAYING' && room.turnOrder.length > 0
      ? room.turnOrder[room.currentTurnIndex % room.turnOrder.length] ?? null
      : null;

  return {
    roomCode: room.roomCode,
    phase: room.phase,
    hostUid: room.hostUid,
    maxPlayers: room.maxPlayers,
    word: room.word,
    gridSize: room.gridSize,
    players,
    turnOrder: [...room.turnOrder],
    currentTurnIndex: room.currentTurnIndex,
    currentTurnUid,
    turnPhase: room.turnPhase,
    announcedNumbers: [...room.announcedNumbers],
    lastAnnouncedNumber: room.lastAnnouncedNumber,
    lastAnnouncedByUid: room.lastAnnouncedByUid,
    matchId: room.matchId,
    matchStartedAt: room.matchStartedAt,
    endedAt: room.endedAt,
    winnerUid: room.winnerUid,
    finishedSummary: room.finishedSummary,
  };
}

function toPrivatePlayerState(room: ServerRoom, player: ServerPlayer): PrivatePlayerState {
  return {
    roomCode: room.roomCode,
    board: [...player.board],
    boardSubmitted: player.boardSubmitted,
    markedIndices: [...player.markedIndices],
    struckLetterIndices: [...player.struckLetterIndices],
  };
}

function checkRateLimit(key: string, maxActions: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateLimitMap.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxActions) {
    rateLimitMap.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitMap.set(key, timestamps);
  return true;
}

async function verifyFirebaseToken(token: string): Promise<{ uid: string; emailVerified: boolean } | null> {
  if (!adminAuth || !token || typeof token !== 'string') return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid || decoded.email_verified !== true) {
      return null;
    }
    return { uid: decoded.uid, emailVerified: true };
  } catch {
    return null;
  }
}

async function main() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        // Same-origin or configured APP_URL
        if (!origin) return callback(null, true);
        const appUrl = process.env.APP_URL;
        if (appUrl && origin === appUrl) return callback(null, true);
        if (origin.includes('localhost') || origin.includes('127.0.0.1') || origin.endsWith('.run.app')) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed'));
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  function broadcastRoomState(room: ServerRoom) {
    room.updatedAt = Date.now();
    scheduleSaveRooms();
    io.to(room.roomCode).emit('room:state', toPublicRoomState(room));
  }

  function emitPrivateState(room: ServerRoom, player: ServerPlayer) {
    if (player.socketId) {
      io.to(player.socketId).emit('room:private_state', toPrivatePlayerState(room, player));
    }
  }

  function scheduleHostTransferIfOffline(room: ServerRoom) {
    const existingTimer = hostTransferTimers.get(room.roomCode);
    if (existingTimer) {
      clearTimeout(existingTimer);
      hostTransferTimers.delete(room.roomCode);
    }
    const currentHost = room.players.get(room.hostUid);
    if (currentHost && currentHost.online) return;

    const timer = setTimeout(() => {
      hostTransferTimers.delete(room.roomCode);
      const latestHost = room.players.get(room.hostUid);
      if (latestHost && latestHost.online) return;
      const candidate = Array.from(room.players.values())
        .filter((p) => p.online && p.uid !== room.hostUid)
        .sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (candidate) {
        room.hostUid = candidate.uid;
        broadcastRoomState(room);
        io.to(room.roomCode).emit('room:notice', {
          message: `Host transferred to ${candidate.username}`,
        });
      }
    }, 15000);

    hostTransferTimers.set(room.roomCode, timer);
  }

  // Express auth middleware
  async function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const verified = await verifyFirebaseToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Authentication required with a verified email account.' });
      return;
    }
    (req as express.Request & { authUid?: string }).authUid = verified.uid;
    next();
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/rooms/:code/validate', requireAuth, (req, res) => {
    const rawCode = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,8}$/.test(rawCode)) {
      res.status(400).json({ exists: false, error: 'Room code must be 6 alphanumeric characters.' });
      return;
    }
    const room = rooms.get(rawCode);
    if (!room) {
      res.status(404).json({ exists: false, error: 'Room not found. Check the code and try again.' });
      return;
    }
    const uid = (req as express.Request & { authUid?: string }).authUid!;
    const alreadyMember = room.players.has(uid);
    if (!alreadyMember && room.phase !== 'LOBBY') {
      res.status(409).json({ exists: true, joinable: false, error: 'This match has already started.' });
      return;
    }
    if (!alreadyMember && room.players.size >= room.maxPlayers) {
      res.status(409).json({ exists: true, joinable: false, error: 'This room is full.' });
      return;
    }
    res.json({
      exists: true,
      joinable: true,
      roomCode: room.roomCode,
      phase: room.phase,
      playerCount: room.players.size,
      maxPlayers: room.maxPlayers,
      word: room.word,
    });
  });

  // Socket.IO auth middleware
  io.use(async (socket, next) => {
    const token = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
    const verified = await verifyFirebaseToken(token);
    if (!verified) {
      next(new Error('Unauthorized: valid verified Firebase session required.'));
      return;
    }
    socket.data.uid = verified.uid;
    next();
  });

  io.on('connection', (socket) => {
    const uid = socket.data.uid as string;

    const ackError = (cb: unknown, error: string) => {
      if (typeof cb === 'function') {
        (cb as (res: { ok: false; error: string }) => void)({ ok: false, error });
      }
    };

    const ackOk = (cb: unknown, payload: Record<string, unknown> = {}) => {
      if (typeof cb === 'function') {
        (cb as (res: { ok: true } & Record<string, unknown>) => void)({ ok: true, ...payload });
      }
    };

    socket.on('room:create', (payload: { username?: string; avatarId?: AvatarId; maxPlayers?: number; word?: string }, cb) => {
      const username = sanitizeUsername(payload?.username);
      const avatarId = sanitizeAvatar(payload?.avatarId);
      const maxPlayersRaw = Number(payload?.maxPlayers ?? 8);
      const maxPlayers = Number.isInteger(maxPlayersRaw) ? Math.min(12, Math.max(2, maxPlayersRaw)) : 8;
      const wordCheck = normalizeWord(payload?.word || 'DREAM');
      const word = wordCheck.ok ? wordCheck.word : 'DREAM';
      const roomCode = generateRoomCode();
      const now = Date.now();

      const hostPlayer: ServerPlayer = {
        uid,
        username,
        avatarId,
        ready: true,
        online: true,
        socketId: socket.id,
        joinedAt: now,
        lastSeenAt: now,
        board: [],
        boardSubmitted: false,
        markedIndices: [],
        struckLetterIndices: [],
      };

      const room: ServerRoom = {
        roomCode,
        phase: 'LOBBY',
        hostUid: uid,
        maxPlayers,
        word,
        gridSize: word.length,
        players: new Map([[uid, hostPlayer]]),
        turnOrder: [],
        currentTurnIndex: 0,
        turnPhase: 'AWAITING_NUMBER',
        announcedNumbers: [],
        lastAnnouncedNumber: null,
        lastAnnouncedByUid: null,
        matchId: null,
        matchStartedAt: null,
        endedAt: null,
        winnerUid: null,
        finishedSummary: null,
        chatHistory: [],
        createdAt: now,
        updatedAt: now,
      };

      rooms.set(roomCode, room);
      socket.join(roomCode);
      socket.data.roomCode = roomCode;

      broadcastRoomState(room);
      emitPrivateState(room, hostPlayer);
      ackOk(cb, { roomCode, state: toPublicRoomState(room) });
    });

    socket.on('room:join', (payload: { roomCode?: string; username?: string; avatarId?: AvatarId }, cb) => {
      const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{6,8}$/.test(roomCode)) {
        return ackError(cb, 'Enter a valid 6-character room code.');
      }
      const room = rooms.get(roomCode);
      if (!room) {
        return ackError(cb, 'Room not found. Double-check the invitation code.');
      }

      const username = sanitizeUsername(payload?.username);
      const avatarId = sanitizeAvatar(payload?.avatarId);
      const now = Date.now();
      let player = room.players.get(uid);

      if (player) {
        // Reconnection or profile refresh inside existing seat
        player.online = true;
        player.socketId = socket.id;
        player.lastSeenAt = now;
        if (payload?.username) player.username = username;
        if (payload?.avatarId) player.avatarId = avatarId;
      } else {
        if (room.phase !== 'LOBBY') {
          return ackError(cb, 'Match already in progress. New players cannot join mid-game.');
        }
        if (room.players.size >= room.maxPlayers) {
          return ackError(cb, `Room is full (max ${room.maxPlayers} players).`);
        }
        player = {
          uid,
          username,
          avatarId,
          ready: false,
          online: true,
          socketId: socket.id,
          joinedAt: now,
          lastSeenAt: now,
          board: [],
          boardSubmitted: false,
          markedIndices: [],
          struckLetterIndices: [],
        };
        room.players.set(uid, player);
      }

      socket.join(roomCode);
      socket.data.roomCode = roomCode;

      if (room.hostUid === uid) {
        const timer = hostTransferTimers.get(roomCode);
        if (timer) {
          clearTimeout(timer);
          hostTransferTimers.delete(roomCode);
        }
      }

      broadcastRoomState(room);
      emitPrivateState(room, player);
      socket.emit('room:chat_history', room.chatHistory);
      ackOk(cb, {
        roomCode,
        state: toPublicRoomState(room),
        privateState: toPrivatePlayerState(room, player),
      });
    });

    socket.on('room:leave', (payload: { roomCode?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackOk(cb);

      room.players.delete(uid);
      socket.leave(roomCode);
      if (socket.data.roomCode === roomCode) {
        socket.data.roomCode = undefined;
      }

      if (room.players.size === 0) {
        const timer = hostTransferTimers.get(roomCode);
        if (timer) {
          clearTimeout(timer);
          hostTransferTimers.delete(roomCode);
        }
        rooms.delete(roomCode);
        scheduleSaveRooms();
        return ackOk(cb);
      }

      if (room.hostUid === uid) {
        const nextHost = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt)[0];
        if (nextHost) {
          room.hostUid = nextHost.uid;
          io.to(roomCode).emit('room:notice', { message: `${nextHost.username} is now the host.` });
        }
      }

      if (room.phase === 'PLAYING') {
        const prevTurnUid = room.turnOrder[room.currentTurnIndex % room.turnOrder.length];
        room.turnOrder = room.turnOrder.filter((id) => id !== uid);
        if (room.turnOrder.length > 0) {
          if (prevTurnUid === uid) {
            room.currentTurnIndex = room.currentTurnIndex % room.turnOrder.length;
            room.turnPhase = 'AWAITING_NUMBER';
          } else {
            const idx = room.turnOrder.indexOf(prevTurnUid);
            room.currentTurnIndex = idx >= 0 ? idx : 0;
          }
        }
      }

      broadcastRoomState(room);
      ackOk(cb);
    });

    socket.on('room:kick', (payload: { roomCode?: string; targetUid?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.hostUid !== uid) return ackError(cb, 'Only the host can remove players.');
      if (room.phase !== 'LOBBY') return ackError(cb, 'Players can only be removed in the lobby.');
      const targetUid = String(payload?.targetUid || '');
      if (!targetUid || targetUid === uid) return ackError(cb, 'Invalid player selected.');

      const target = room.players.get(targetUid);
      if (!target) return ackError(cb, 'Player is not in the room.');

      if (target.socketId) {
        io.to(target.socketId).emit('room:kicked', { roomCode, reason: 'Removed by the host.' });
        const targetSocket = io.sockets.sockets.get(target.socketId);
        if (targetSocket) {
          targetSocket.leave(roomCode);
          targetSocket.data.roomCode = undefined;
        }
      }

      room.players.delete(targetUid);
      broadcastRoomState(room);
      ackOk(cb);
    });

    socket.on('room:toggle_ready', (payload: { roomCode?: string; ready?: boolean }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.phase !== 'LOBBY') return ackError(cb, 'Ready status can only be changed in the lobby.');
      const player = room.players.get(uid);
      if (!player) return ackError(cb, 'You are not in this room.');

      player.ready = typeof payload?.ready === 'boolean' ? payload.ready : !player.ready;
      broadcastRoomState(room);
      ackOk(cb, { ready: player.ready });
    });

    socket.on('room:update_settings', (payload: { roomCode?: string; word?: string; maxPlayers?: number }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.hostUid !== uid) return ackError(cb, 'Only the host can change game settings.');
      if (room.phase !== 'LOBBY') return ackError(cb, 'Word and grid size are locked once the game begins.');

      if (payload?.word !== undefined) {
        const wordResult = normalizeWord(payload.word);
        if (!wordResult.ok) return ackError(cb, wordResult.error);
        if (wordResult.word !== room.word) {
          room.word = wordResult.word;
          room.gridSize = wordResult.word.length;
          // Reset non-host ready flags so everyone confirms the updated word
          for (const p of room.players.values()) {
            if (p.uid !== room.hostUid) {
              p.ready = false;
            }
          }
        }
      }

      if (payload?.maxPlayers !== undefined) {
        const maxPlayers = Number(payload.maxPlayers);
        if (!Number.isInteger(maxPlayers) || maxPlayers < Math.max(2, room.players.size) || maxPlayers > 12) {
          return ackError(cb, `Player limit must be between ${Math.max(2, room.players.size)} and 12.`);
        }
        room.maxPlayers = maxPlayers;
      }

      broadcastRoomState(room);
      ackOk(cb);
    });

    socket.on('room:start_setup', (payload: { roomCode?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.hostUid !== uid) return ackError(cb, 'Only the host can start the game.');
      if (room.phase !== 'LOBBY') return ackError(cb, 'Game already started.');
      if (room.players.size < 2) return ackError(cb, 'At least 2 players are required to start.');

      const allReady = Array.from(room.players.values()).every((p) => p.ready || p.uid === room.hostUid);
      if (!allReady) {
        return ackError(cb, 'All players must confirm Ready before starting.');
      }

      room.phase = 'BOARD_SETUP';
      room.announcedNumbers = [];
      room.lastAnnouncedNumber = null;
      room.lastAnnouncedByUid = null;
      room.winnerUid = null;
      room.finishedSummary = null;
      room.endedAt = null;
      room.matchId = null;
      room.matchStartedAt = null;

      for (const p of room.players.values()) {
        p.board = new Array(room.gridSize * room.gridSize).fill(0);
        p.boardSubmitted = false;
        p.markedIndices = [];
        p.struckLetterIndices = [];
        emitPrivateState(room, p);
      }

      broadcastRoomState(room);
      ackOk(cb);
    });

    socket.on('board:submit', (payload: { roomCode?: string; board?: number[] }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.phase !== 'BOARD_SETUP') return ackError(cb, 'Boards can only be submitted during board setup.');
      const player = room.players.get(uid);
      if (!player) return ackError(cb, 'Player not found in room.');
      if (player.boardSubmitted) return ackError(cb, 'Your board is already locked for this match.');

      const check = validateBoard(payload?.board, room.gridSize);
      if (!check.ok) return ackError(cb, check.error);

      player.board = check.values;
      player.boardSubmitted = true;
      player.markedIndices = [];
      player.struckLetterIndices = [];
      emitPrivateState(room, player);

      const everyoneSubmitted = Array.from(room.players.values()).every((p) => p.boardSubmitted);
      if (everyoneSubmitted) {
        const orderedPlayers = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
        room.phase = 'PLAYING';
        room.turnOrder = orderedPlayers.map((p) => p.uid);
        room.currentTurnIndex = 0;
        room.turnPhase = 'AWAITING_NUMBER';
        room.matchStartedAt = Date.now();
        room.matchId = `gb_${room.roomCode}_${room.matchStartedAt}_${crypto.randomBytes(3).toString('hex')}`;
      }

      broadcastRoomState(room);
      ackOk(cb);
    });

    socket.on('game:announce_number', (payload: { roomCode?: string; number?: number }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.phase !== 'PLAYING') return ackError(cb, 'Match is not currently active.');

      const currentTurnUid = room.turnOrder[room.currentTurnIndex % room.turnOrder.length];
      if (uid !== currentTurnUid) {
        return ackError(cb, 'Wait for your turn before announcing a number.');
      }
      if (room.turnPhase !== 'AWAITING_NUMBER') {
        return ackError(cb, 'You already announced a number this turn. Click DONE to pass the turn.');
      }

      const num = Number(payload?.number);
      const maxNum = room.gridSize * room.gridSize;
      if (!Number.isInteger(num) || num < 1 || num > maxNum) {
        return ackError(cb, `Number must be a whole number between 1 and ${maxNum}.`);
      }
      if (room.announcedNumbers.includes(num)) {
        return ackError(cb, `Number ${num} has already been announced in this match.`);
      }

      room.announcedNumbers.push(num);
      room.lastAnnouncedNumber = num;
      room.lastAnnouncedByUid = uid;
      room.turnPhase = 'AWAITING_DONE';

      // Note: Do NOT auto-mark any player's board!
      broadcastRoomState(room);
      ackOk(cb, { number: num });
    });

    socket.on('game:end_turn', (payload: { roomCode?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.phase !== 'PLAYING') return ackError(cb, 'Match is not currently active.');

      const currentTurnUid = room.turnOrder[room.currentTurnIndex % room.turnOrder.length];
      if (uid !== currentTurnUid) {
        return ackError(cb, 'Only the active player can complete this turn.');
      }
      if (room.turnPhase !== 'AWAITING_DONE') {
        return ackError(cb, 'Announce a number before clicking DONE.');
      }

      room.currentTurnIndex = (room.currentTurnIndex + 1) % room.turnOrder.length;
      room.turnPhase = 'AWAITING_NUMBER';

      broadcastRoomState(room);
      ackOk(cb);
    });

    socket.on('game:toggle_mark', (payload: { roomCode?: string; cellIndex?: number }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.phase !== 'PLAYING') return ackError(cb, 'Match is not active.');

      const player = room.players.get(uid);
      if (!player) return ackError(cb, 'Player not in room.');

      const cellIndex = Number(payload?.cellIndex);
      if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= player.board.length) {
        return ackError(cb, 'Invalid grid cell.');
      }

      const cellValue = player.board[cellIndex];
      if (!room.announcedNumbers.includes(cellValue)) {
        return ackError(cb, `Number ${cellValue} has not been announced yet.`);
      }

      const existingIdx = player.markedIndices.indexOf(cellIndex);
      if (existingIdx >= 0) {
        player.markedIndices.splice(existingIdx, 1);
      } else {
        player.markedIndices.push(cellIndex);
      }

      room.updatedAt = Date.now();
      scheduleSaveRooms();
      emitPrivateState(room, player);
      ackOk(cb, { markedIndices: player.markedIndices });
    });

    socket.on('game:toggle_letter', (payload: { roomCode?: string; slotIndex?: number }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.phase !== 'PLAYING') return ackError(cb, 'Match is not active.');

      const player = room.players.get(uid);
      if (!player) return ackError(cb, 'Player not in room.');

      const slotIndex = Number(payload?.slotIndex);
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= room.word.length) {
        return ackError(cb, 'Invalid letter slot.');
      }

      const existingIdx = player.struckLetterIndices.indexOf(slotIndex);
      if (existingIdx >= 0) {
        player.struckLetterIndices.splice(existingIdx, 1);
      } else {
        player.struckLetterIndices.push(slotIndex);
      }

      room.updatedAt = Date.now();
      scheduleSaveRooms();
      emitPrivateState(room, player);
      ackOk(cb, { struckLetterIndices: player.struckLetterIndices });
    });

    socket.on('game:declare_winner', (payload: { roomCode?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.phase !== 'PLAYING') return ackError(cb, 'This match has already ended.');

      const player = room.players.get(uid);
      if (!player) return ackError(cb, 'Player not found in room.');
      if (player.struckLetterIndices.length < room.word.length) {
        return ackError(cb, `Strike all ${room.word.length} letters in ${room.word} before declaring victory!`);
      }

      const endedAt = Date.now();
      const durationSeconds = room.matchStartedAt
        ? Math.max(1, Math.round((endedAt - room.matchStartedAt) / 1000))
        : 1;

      const sortedPlayers = Array.from(room.players.values()).sort((a, b) => {
        if (a.uid === uid) return -1;
        if (b.uid === uid) return 1;
        const diff = b.struckLetterIndices.length - a.struckLetterIndices.length;
        if (diff !== 0) return diff;
        return a.joinedAt - b.joinedAt;
      });

      const participants: MatchParticipantRanking[] = sortedPlayers.map((p, index) => ({
        uid: p.uid,
        username: p.username,
        avatarId: p.avatarId,
        lettersStruck: p.struckLetterIndices.length,
        rank: index + 1,
      }));

      const secondPlaceUid = participants.length >= 2 ? participants[1].uid : '';
      const matchId = room.matchId || `gb_${room.roomCode}_${endedAt}`;

      const finishedSummary: FinishedMatchSummary = {
        matchId,
        roomCode: room.roomCode,
        word: room.word,
        gridSize: room.gridSize,
        winnerUid: player.uid,
        winnerUsername: player.username,
        winnerAvatarId: player.avatarId,
        secondPlaceUid,
        participantUids: participants.map((p) => p.uid),
        participants,
        durationSeconds,
        totalAnnouncements: room.announcedNumbers.length,
        createdByUid: player.uid,
      };

      room.phase = 'FINISHED';
      room.endedAt = endedAt;
      room.winnerUid = player.uid;
      room.finishedSummary = finishedSummary;

      broadcastRoomState(room);
      ackOk(cb, { finishedSummary });
    });

    socket.on('room:reset_to_lobby', (payload: { roomCode?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      if (room.hostUid !== uid) return ackError(cb, 'Only the host can start a new round.');
      if (room.phase !== 'FINISHED') return ackError(cb, 'Current match is still in progress.');

      room.phase = 'LOBBY';
      room.turnOrder = [];
      room.currentTurnIndex = 0;
      room.turnPhase = 'AWAITING_NUMBER';
      room.announcedNumbers = [];
      room.lastAnnouncedNumber = null;
      room.lastAnnouncedByUid = null;
      room.matchId = null;
      room.matchStartedAt = null;
      room.endedAt = null;
      room.winnerUid = null;
      room.finishedSummary = null;

      for (const p of room.players.values()) {
        p.ready = p.uid === room.hostUid;
        p.board = [];
        p.boardSubmitted = false;
        p.markedIndices = [];
        p.struckLetterIndices = [];
        emitPrivateState(room, p);
      }

      broadcastRoomState(room);
      ackOk(cb);
    });

    socket.on('room:react', (payload: { roomCode?: string; emoji?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      const player = room.players.get(uid);
      if (!player) return ackError(cb, 'Not in room.');

      const emoji = String(payload?.emoji || '');
      if (!ALLOWED_EMOJIS.has(emoji)) return ackError(cb, 'Unsupported reaction emoji.');
      if (!checkRateLimit(`react:${uid}`, 8, 4000)) {
        return ackError(cb, 'Slow down on reactions for a moment!');
      }

      const event: EmojiReactionEvent = {
        id: `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        uid: player.uid,
        username: player.username,
        avatarId: player.avatarId,
        emoji,
        timestamp: Date.now(),
      };
      io.to(roomCode).emit('room:reaction', event);
      ackOk(cb);
    });

    socket.on('room:chat', (payload: { roomCode?: string; text?: string }, cb) => {
      const roomCode = String(payload?.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return ackError(cb, 'Room not found.');
      const player = room.players.get(uid);
      if (!player) return ackError(cb, 'Not in room.');

      const text = typeof payload?.text === 'string' ? payload.text.trim().slice(0, 180) : '';
      if (!text) return ackError(cb, 'Message cannot be empty.');
      if (!checkRateLimit(`chat:${uid}`, 6, 5000)) {
        return ackError(cb, 'Sending messages too fast.');
      }

      const msg: ChatMessageEvent = {
        id: `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        uid: player.uid,
        username: player.username,
        avatarId: player.avatarId,
        text,
        timestamp: Date.now(),
      };
      room.chatHistory.push(msg);
      if (room.chatHistory.length > 50) {
        room.chatHistory.shift();
      }
      scheduleSaveRooms();
      io.to(roomCode).emit('room:chat_message', msg);
      ackOk(cb);
    });

    socket.on('disconnect', () => {
      const roomCode = socket.data.roomCode as string | undefined;
      if (!roomCode) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(uid);
      if (!player || player.socketId !== socket.id) return;

      player.online = false;
      player.socketId = null;
      player.lastSeenAt = Date.now();
      broadcastRoomState(room);

      if (room.hostUid === uid) {
        scheduleHostTransferIfOffline(room);
      }
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`GRIDBINGO server listening on http://0.0.0.0:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
