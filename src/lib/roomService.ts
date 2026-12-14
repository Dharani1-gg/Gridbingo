import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import {
  REACTION_EMOJIS,
  type AvatarId,
  type ChatMessageEvent,
  type EmojiReactionEvent,
  type FinishedMatchSummary,
  type MatchParticipantRanking,
  type PrivatePlayerState,
  type PublicPlayerView,
  type PublicRoomState,
  type RoomPhase,
  type TurnPhase,
} from '../shared/types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeUsernameForBlueprint } from './firestoreService';

const VALID_AVATARS = new Set<AvatarId>(['fox', 'frog', 'robot', 'cat', 'dino', 'shiba']);

function sanitizeAvatar(raw: unknown): AvatarId {
  if (typeof raw === 'string' && VALID_AVATARS.has(raw as AvatarId)) {
    return raw as AvatarId;
  }
  return 'fox';
}

function normalizeWord(word: string): { ok: true; word: string } | { ok: false; error: string } {
  const cleaned = word.trim().toUpperCase();
  if (!/^[A-Z]+$/.test(cleaned)) {
    return { ok: false, error: 'Word must contain only alphabetic letters (A-Z).' };
  }
  if (cleaned.length < 3 || cleaned.length > 10) {
    return { ok: false, error: 'Word must be between 3 and 10 letters.' };
  }
  return { ok: true, word: cleaned };
}

function generateRandomId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now()}_${hex}`;
}

async function generateUniqueRoomCode(): Promise<string> {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 15; attempt++) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    const existing = await getDoc(doc(db, 'rooms', code));
    if (!existing.exists()) return code;
  }
  throw new Error('Could not allocate a unique room code. Please try again.');
}

function validateBoardNumbers(board: number[], gridSize: number): void {
  const totalCells = gridSize * gridSize;
  if (!Array.isArray(board) || board.length !== totalCells) {
    throw new Error(`Board must contain exactly ${totalCells} cells.`);
  }
  const seen = new Set<number>();
  for (const raw of board) {
    const val = Number(raw);
    if (!Number.isInteger(val) || val < 1 || val > totalCells) {
      throw new Error(`Every cell must be a whole number from 1 to ${totalCells}.`);
    }
    if (seen.has(val)) {
      throw new Error(`Duplicate number ${val} found.`);
    }
    seen.add(val);
  }
}

export interface RoomDocRaw {
  roomCode: string;
  phase: RoomPhase;
  roundNumber: number;
  hostUid: string;
  maxPlayers: number;
  word: string;
  gridSize: number;
  participantUids: string[];
  turnOrder: string[];
  currentTurnIndex: number;
  turnPhase: TurnPhase;
  announcedNumbers: number[];
  lastAnnouncedNumber: number;
  lastAnnouncedByUid: string;
  matchId: string;
  matchStartedAtMs: number;
  endedAtMs: number;
  winnerUid: string;
  finishedSummary: FinishedMatchSummary | null;
}

export interface RoomPlayerRaw {
  uid: string;
  username: string;
  avatarId: AvatarId;
  ready: boolean;
  online: boolean;
  boardSubmitted: boolean;
  lettersStruckCount: number;
  joinedAtMs: number;
  lastSeenAtMs: number;
}

export function buildPublicRoomState(room: RoomDocRaw, players: RoomPlayerRaw[]): PublicRoomState {
  const now = Date.now();
  const sortedPlayers: PublicPlayerView[] = [...players]
    .sort((a, b) => a.joinedAtMs - b.joinedAtMs)
    .map((p) => ({
      uid: p.uid,
      username: p.username,
      avatarId: p.avatarId,
      isHost: p.uid === room.hostUid,
      ready: p.ready,
      online: p.online && now - p.lastSeenAtMs < 90_000,
      boardSubmitted: p.boardSubmitted,
      joinedAt: p.joinedAtMs,
    }));

  const currentTurnUid =
    room.phase === 'PLAYING' && room.turnOrder.length > 0
      ? room.turnOrder[room.currentTurnIndex % room.turnOrder.length] ?? null
      : null;

  return {
    roomCode: room.roomCode,
    phase: room.phase,
    roundNumber: room.roundNumber,
    hostUid: room.hostUid,
    maxPlayers: room.maxPlayers,
    word: room.word,
    gridSize: room.gridSize,
    players: sortedPlayers,
    turnOrder: [...room.turnOrder],
    currentTurnIndex: room.currentTurnIndex,
    currentTurnUid,
    turnPhase: room.turnPhase,
    announcedNumbers: [...room.announcedNumbers],
    lastAnnouncedNumber: room.lastAnnouncedNumber > 0 ? room.lastAnnouncedNumber : null,
    lastAnnouncedByUid: room.lastAnnouncedByUid || null,
    matchId: room.matchId || null,
    matchStartedAt: room.matchStartedAtMs > 0 ? room.matchStartedAtMs : null,
    endedAt: room.endedAtMs > 0 ? room.endedAtMs : null,
    winnerUid: room.winnerUid || null,
    finishedSummary: room.finishedSummary,
  };
}

export async function createRoomInFirestore(
  uid: string,
  rawUsername: string,
  rawAvatarId: AvatarId,
  rawWord: string,
  rawMaxPlayers: number
): Promise<string> {
  const wordCheck = normalizeWord(rawWord || 'DREAM');
  if (!wordCheck.ok) throw new Error(wordCheck.error);
  const word = wordCheck.word;
  const maxPlayers = Number.isInteger(rawMaxPlayers) ? Math.min(12, Math.max(2, rawMaxPlayers)) : 6;
  const username = sanitizeUsernameForBlueprint(rawUsername);
  const avatarId = sanitizeAvatar(rawAvatarId);
  const roomCode = await generateUniqueRoomCode();

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomCode), {
    roomCode,
    phase: 'LOBBY',
    roundNumber: 1,
    hostUid: uid,
    maxPlayers,
    word,
    gridSize: word.length,
    participantUids: [uid],
    turnOrder: [],
    currentTurnIndex: 0,
    turnPhase: 'AWAITING_NUMBER',
    announcedNumbers: [],
    lastAnnouncedNumber: 0,
    lastAnnouncedByUid: '',
    matchId: '',
    matchStartedAtMs: 0,
    endedAtMs: 0,
    winnerUid: '',
    finishedSummary: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'rooms', roomCode, 'players', uid), {
    uid,
    username,
    avatarId,
    ready: true,
    online: true,
    boardSubmitted: false,
    lettersStruckCount: 0,
    joinedAtMs: Date.now(),
    lastSeenAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    // Create private board document after room membership is established
    await setDoc(doc(db, 'rooms', roomCode, 'privateBoards', uid), {
      uid,
      roomCode,
      roundNumber: 0,
      board: [],
      boardSubmitted: false,
      markedIndices: [],
      struckLetterIndices: [],
      updatedAt: serverTimestamp(),
    });
    return roomCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
  }
}

export async function joinRoomInFirestore(
  rawRoomCode: string,
  uid: string,
  rawUsername: string,
  rawAvatarId: AvatarId
): Promise<string> {
  const roomCode = rawRoomCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6,8}$/.test(roomCode)) {
    throw new Error('Enter a valid 6-character room code.');
  }

  const roomRef = doc(db, 'rooms', roomCode);
  let snap;
  try {
    snap = await getDoc(roomRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${roomCode}`);
  }

  if (!snap.exists()) {
    throw new Error('Room not found. Double-check the invitation code.');
  }

  const data = snap.data() as RoomDocRaw;
  const username = sanitizeUsernameForBlueprint(rawUsername);
  const avatarId = sanitizeAvatar(rawAvatarId);
  const alreadyMember = Array.isArray(data.participantUids) && data.participantUids.includes(uid);

  if (alreadyMember) {
    // Reconnection into existing seat
    const playerRef = doc(db, 'rooms', roomCode, 'players', uid);
    try {
      const pSnap = await getDoc(playerRef);
      if (pSnap.exists()) {
        await updateDoc(playerRef, {
          username,
          avatarId,
          online: true,
          lastSeenAt: serverTimestamp(),
        });
      } else {
        await setDoc(playerRef, {
          uid,
          username,
          avatarId,
          ready: false,
          online: true,
          boardSubmitted: false,
          lettersStruckCount: 0,
          joinedAtMs: Date.now(),
          lastSeenAt: serverTimestamp(),
        });
      }
      const boardRef = doc(db, 'rooms', roomCode, 'privateBoards', uid);
      const bSnap = await getDoc(boardRef);
      if (!bSnap.exists()) {
        await setDoc(boardRef, {
          uid,
          roomCode,
          roundNumber: 0,
          board: [],
          boardSubmitted: false,
          markedIndices: [],
          struckLetterIndices: [],
          updatedAt: serverTimestamp(),
        });
      }
      return roomCode;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}/players/${uid}`);
    }
  }

  if (data.phase !== 'LOBBY') {
    throw new Error('Match already in progress. New players cannot join mid-game.');
  }
  if (data.participantUids.length >= data.maxPlayers) {
    throw new Error(`Room is full (max ${data.maxPlayers} players).`);
  }

  const batch = writeBatch(db);
  batch.update(roomRef, {
    participantUids: [...data.participantUids, uid],
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'rooms', roomCode, 'players', uid), {
    uid,
    username,
    avatarId,
    ready: false,
    online: true,
    boardSubmitted: false,
    lettersStruckCount: 0,
    joinedAtMs: Date.now(),
    lastSeenAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await setDoc(doc(db, 'rooms', roomCode, 'privateBoards', uid), {
      uid,
      roomCode,
      roundNumber: 0,
      board: [],
      boardSubmitted: false,
      markedIndices: [],
      struckLetterIndices: [],
      updatedAt: serverTimestamp(),
    });
    return roomCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
  }
}

export async function leaveRoomInFirestore(roomCode: string, uid: string): Promise<void> {
  const roomRef = doc(db, 'rooms', roomCode);
  const playerRef = doc(db, 'rooms', roomCode, 'players', uid);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const data = snap.data() as RoomDocRaw;
      const remaining = (data.participantUids || []).filter((id) => id !== uid);

      if (remaining.length === 0) {
        tx.delete(playerRef);
        tx.delete(roomRef);
        return;
      }

      const nextHostUid = data.hostUid === uid ? remaining[0] : data.hostUid;
      let nextTurnOrder = data.turnOrder || [];
      let nextTurnIndex = data.currentTurnIndex || 0;
      let nextTurnPhase = data.turnPhase || 'AWAITING_NUMBER';

      if (data.phase === 'PLAYING' && nextTurnOrder.length > 0) {
        const prevTurnUid = nextTurnOrder[nextTurnIndex % nextTurnOrder.length];
        nextTurnOrder = nextTurnOrder.filter((id) => id !== uid);
        if (nextTurnOrder.length > 0) {
          if (prevTurnUid === uid) {
            nextTurnIndex = nextTurnIndex % nextTurnOrder.length;
            nextTurnPhase = 'AWAITING_NUMBER';
          } else {
            const idx = nextTurnOrder.indexOf(prevTurnUid);
            nextTurnIndex = idx >= 0 ? idx : 0;
          }
        }
      }

      tx.update(roomRef, {
        participantUids: remaining,
        hostUid: nextHostUid,
        turnOrder: nextTurnOrder,
        currentTurnIndex: nextTurnIndex,
        turnPhase: nextTurnPhase,
        updatedAt: serverTimestamp(),
      });
      tx.delete(playerRef);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
  }
}

export async function kickPlayerInFirestore(roomCode: string, targetUid: string): Promise<void> {
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;
    const data = snap.data() as RoomDocRaw;
    const nextParticipants = data.participantUids.filter((id) => id !== targetUid);
    const batch = writeBatch(db);
    batch.update(roomRef, {
      participantUids: nextParticipants,
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'rooms', roomCode, 'players', targetUid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
  }
}

export async function toggleReadyInFirestore(roomCode: string, uid: string, nextReady: boolean): Promise<void> {
  const path = `rooms/${roomCode}/players/${uid}`;
  try {
    await updateDoc(doc(db, 'rooms', roomCode, 'players', uid), {
      ready: nextReady,
      lastSeenAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateLobbySettingsInFirestore(
  roomCode: string,
  hostUid: string,
  rawWord: string,
  maxPlayers: number,
  players: PublicPlayerView[],
  currentWord: string
): Promise<void> {
  const wordCheck = normalizeWord(rawWord);
  if (!wordCheck.ok) throw new Error(wordCheck.error);
  const word = wordCheck.word;

  if (!Number.isInteger(maxPlayers) || maxPlayers < Math.max(2, players.length) || maxPlayers > 12) {
    throw new Error(`Player limit must be between ${Math.max(2, players.length)} and 12.`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', roomCode), {
    word,
    gridSize: word.length,
    maxPlayers,
    updatedAt: serverTimestamp(),
  });

  if (word !== currentWord) {
    for (const p of players) {
      if (p.uid !== hostUid) {
        batch.update(doc(db, 'rooms', roomCode, 'players', p.uid), {
          ready: false,
          lastSeenAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function startBoardSetupInFirestore(
  roomCode: string,
  players: PublicPlayerView[],
  hostUid: string
): Promise<void> {
  if (players.length < 2) {
    throw new Error('At least 2 players are required to start.');
  }
  const allReady = players.every((p) => p.ready || p.uid === hostUid);
  if (!allReady) {
    throw new Error('All players must confirm Ready before starting.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', roomCode), {
    phase: 'BOARD_SETUP',
    announcedNumbers: [],
    lastAnnouncedNumber: 0,
    lastAnnouncedByUid: '',
    winnerUid: '',
    finishedSummary: null,
    matchId: '',
    matchStartedAtMs: 0,
    endedAtMs: 0,
    turnOrder: [],
    currentTurnIndex: 0,
    turnPhase: 'AWAITING_NUMBER',
    updatedAt: serverTimestamp(),
  });

  for (const p of players) {
    batch.update(doc(db, 'rooms', roomCode, 'players', p.uid), {
      boardSubmitted: false,
      lettersStruckCount: 0,
      lastSeenAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
  }
}

export async function submitBoardInFirestore(
  roomCode: string,
  uid: string,
  roundNumber: number,
  gridSize: number,
  board: number[]
): Promise<void> {
  validateBoardNumbers(board, gridSize);

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomCode, 'privateBoards', uid), {
    uid,
    roomCode,
    roundNumber,
    board,
    boardSubmitted: true,
    markedIndices: [],
    struckLetterIndices: [],
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', roomCode, 'players', uid), {
    boardSubmitted: true,
    lettersStruckCount: 0,
    lastSeenAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}/privateBoards/${uid}`);
  }
}

export async function tryTransitionToPlaying(roomCode: string, players: PublicPlayerView[]): Promise<void> {
  if (players.length < 2 || !players.every((p) => p.boardSubmitted)) return;

  const turnOrder = [...players].sort((a, b) => a.joinedAt - b.joinedAt).map((p) => p.uid);
  const now = Date.now();
  const matchId = generateRandomId(`gb_${roomCode}`);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(doc(db, 'rooms', roomCode));
      if (!snap.exists()) return;
      const data = snap.data() as RoomDocRaw;
      if (data.phase !== 'BOARD_SETUP') return;
      if (turnOrder.length !== data.participantUids.length) return;

      tx.update(doc(db, 'rooms', roomCode), {
        phase: 'PLAYING',
        turnOrder,
        currentTurnIndex: 0,
        turnPhase: 'AWAITING_NUMBER',
        matchId,
        matchStartedAtMs: now,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Another participant transitioned concurrently — safe to ignore
  }
}

export async function announceNumberInFirestore(
  roomCode: string,
  uid: string,
  number: number
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const roomRef = doc(db, 'rooms', roomCode);
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('Room not found.');
      const room = snap.data() as RoomDocRaw;
      if (room.phase !== 'PLAYING') throw new Error('Match is not currently active.');

      const currentTurnUid = room.turnOrder[room.currentTurnIndex % room.turnOrder.length];
      if (currentTurnUid !== uid) throw new Error('Wait for your turn before announcing a number.');
      if (room.turnPhase !== 'AWAITING_NUMBER') {
        throw new Error('You already announced a number this turn. Click DONE to pass the turn.');
      }

      const maxNum = room.gridSize * room.gridSize;
      if (!Number.isInteger(number) || number < 1 || number > maxNum) {
        throw new Error(`Number must be a whole number between 1 and ${maxNum}.`);
      }
      if (room.announcedNumbers.includes(number)) {
        throw new Error(`Number ${number} has already been announced in this match.`);
      }

      tx.update(roomRef, {
        announcedNumbers: [...room.announcedNumbers, number],
        lastAnnouncedNumber: number,
        lastAnnouncedByUid: uid,
        turnPhase: 'AWAITING_DONE',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function endTurnInFirestore(roomCode: string, uid: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const roomRef = doc(db, 'rooms', roomCode);
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('Room not found.');
      const room = snap.data() as RoomDocRaw;
      if (room.phase !== 'PLAYING') throw new Error('Match is not active.');

      const currentTurnUid = room.turnOrder[room.currentTurnIndex % room.turnOrder.length];
      if (currentTurnUid !== uid) throw new Error('Only the active player can complete this turn.');
      if (room.turnPhase !== 'AWAITING_DONE') throw new Error('Announce a number before clicking DONE.');

      const nextIndex = (room.currentTurnIndex + 1) % room.turnOrder.length;
      tx.update(roomRef, {
        currentTurnIndex: nextIndex,
        turnPhase: 'AWAITING_NUMBER',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function toggleMarkInFirestore(
  roomCode: string,
  uid: string,
  cellIndex: number,
  announcedNumbers: number[]
): Promise<void> {
  const boardRef = doc(db, 'rooms', roomCode, 'privateBoards', uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(boardRef);
      if (!snap.exists()) throw new Error('Private board not found.');
      const data = snap.data() as { board: number[]; markedIndices: number[] };
      if (!Array.isArray(data.board) || cellIndex < 0 || cellIndex >= data.board.length) {
        throw new Error('Invalid grid cell.');
      }
      const val = data.board[cellIndex];
      if (!announcedNumbers.includes(val)) {
        throw new Error(`Number ${val} has not been announced yet.`);
      }
      const marked = new Set<number>(data.markedIndices || []);
      if (marked.has(cellIndex)) marked.delete(cellIndex);
      else marked.add(cellIndex);

      tx.update(boardRef, {
        markedIndices: Array.from(marked),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}/privateBoards/${uid}`);
  }
}

export async function toggleLetterInFirestore(
  roomCode: string,
  uid: string,
  slotIndex: number,
  wordLength: number
): Promise<void> {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= wordLength) {
    throw new Error('Invalid letter slot.');
  }

  const boardRef = doc(db, 'rooms', roomCode, 'privateBoards', uid);
  const playerRef = doc(db, 'rooms', roomCode, 'players', uid);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(boardRef);
      if (!snap.exists()) throw new Error('Private board not found.');
      const data = snap.data() as { struckLetterIndices: number[] };
      const struck = new Set<number>(data.struckLetterIndices || []);
      if (struck.has(slotIndex)) struck.delete(slotIndex);
      else struck.add(slotIndex);

      const nextArr = Array.from(struck);
      tx.update(boardRef, {
        struckLetterIndices: nextArr,
        updatedAt: serverTimestamp(),
      });
      tx.update(playerRef, {
        lettersStruckCount: nextArr.length,
        lastSeenAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}/privateBoards/${uid}`);
  }
}

export async function declareWinnerInFirestore(
  roomCode: string,
  uid: string,
  playersRaw: RoomPlayerRaw[]
): Promise<void> {
  const roomRef = doc(db, 'rooms', roomCode);
  const boardRef = doc(db, 'rooms', roomCode, 'privateBoards', uid);

  try {
    await runTransaction(db, async (tx) => {
      const [roomSnap, boardSnap] = await Promise.all([tx.get(roomRef), tx.get(boardRef)]);
      if (!roomSnap.exists()) throw new Error('Room not found.');
      if (!boardSnap.exists()) throw new Error('Board not found.');

      const room = roomSnap.data() as RoomDocRaw;
      const board = boardSnap.data() as { struckLetterIndices: number[] };
      if (room.phase !== 'PLAYING') throw new Error('This match has already ended.');
      if ((board.struckLetterIndices || []).length < room.word.length) {
        throw new Error(`Strike all ${room.word.length} letters in ${room.word} before declaring victory!`);
      }

      const winner = playersRaw.find((p) => p.uid === uid);
      if (!winner) throw new Error('Player not found in room.');

      const endedAtMs = Date.now();
      const durationSeconds = room.matchStartedAtMs > 0
        ? Math.max(1, Math.round((endedAtMs - room.matchStartedAtMs) / 1000))
        : 1;

      const sorted = [...playersRaw].sort((a, b) => {
        if (a.uid === uid) return -1;
        if (b.uid === uid) return 1;
        const diff = b.lettersStruckCount - a.lettersStruckCount;
        if (diff !== 0) return diff;
        return a.joinedAtMs - b.joinedAtMs;
      });

      const participants: MatchParticipantRanking[] = sorted.map((p, idx) => ({
        uid: p.uid,
        username: p.username,
        avatarId: p.avatarId,
        lettersStruck: p.uid === uid ? room.word.length : p.lettersStruckCount,
        rank: idx + 1,
      }));

      const secondPlaceUid = participants.length >= 2 ? participants[1].uid : '';
      const matchId = room.matchId || generateRandomId(`gb_${roomCode}`);

      const finishedSummary: FinishedMatchSummary = {
        matchId,
        roomCode,
        word: room.word,
        gridSize: room.gridSize,
        winnerUid: winner.uid,
        winnerUsername: winner.username,
        winnerAvatarId: winner.avatarId,
        secondPlaceUid,
        participantUids: participants.map((p) => p.uid),
        participants,
        durationSeconds,
        totalAnnouncements: Math.max(1, room.announcedNumbers.length),
        createdByUid: winner.uid,
      };

      tx.update(roomRef, {
        phase: 'FINISHED',
        endedAtMs,
        winnerUid: winner.uid,
        finishedSummary,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function resetToLobbyInFirestore(
  roomCode: string,
  hostUid: string,
  currentRoundNumber: number,
  players: PublicPlayerView[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', roomCode), {
    phase: 'LOBBY',
    roundNumber: currentRoundNumber + 1,
    turnOrder: [],
    currentTurnIndex: 0,
    turnPhase: 'AWAITING_NUMBER',
    announcedNumbers: [],
    lastAnnouncedNumber: 0,
    lastAnnouncedByUid: '',
    matchId: '',
    matchStartedAtMs: 0,
    endedAtMs: 0,
    winnerUid: '',
    finishedSummary: null,
    updatedAt: serverTimestamp(),
  });

  for (const p of players) {
    batch.update(doc(db, 'rooms', roomCode, 'players', p.uid), {
      ready: p.uid === hostUid,
      boardSubmitted: false,
      lettersStruckCount: 0,
      lastSeenAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
  }
}

export async function sendRoomReactionInFirestore(
  roomCode: string,
  uid: string,
  username: string,
  avatarId: AvatarId,
  emoji: string
): Promise<void> {
  if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) {
    throw new Error('Unsupported reaction emoji.');
  }
  const id = generateRandomId('rx');
  try {
    await setDoc(doc(db, 'rooms', roomCode, 'reactions', id), {
      id,
      uid,
      username: sanitizeUsernameForBlueprint(username),
      avatarId: sanitizeAvatar(avatarId),
      emoji,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${roomCode}/reactions/${id}`);
  }
}

export async function sendRoomChatInFirestore(
  roomCode: string,
  uid: string,
  username: string,
  avatarId: AvatarId,
  rawText: string
): Promise<void> {
  const text = rawText.trim().slice(0, 180);
  if (!text) return;
  const id = generateRandomId('msg');
  try {
    await setDoc(doc(db, 'rooms', roomCode, 'messages', id), {
      id,
      uid,
      username: sanitizeUsernameForBlueprint(username),
      avatarId: sanitizeAvatar(avatarId),
      text,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${roomCode}/messages/${id}`);
  }
}

export async function sendPresenceHeartbeat(roomCode: string, uid: string, online: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'rooms', roomCode, 'players', uid), {
      online,
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking heartbeat
  }
}

export async function claimHostIfOffline(roomCode: string, newHostUid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      hostUid: newHostUid,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore concurrent host claim
  }
}

export function subscribeToRoom(
  roomCode: string,
  myUid: string,
  callbacks: {
    onRoom: (room: RoomDocRaw | null) => void;
    onPlayers: (players: RoomPlayerRaw[]) => void;
    onPrivateBoard: (board: PrivatePlayerState | null, boardRoundNumber: number) => void;
    onMessages: (messages: ChatMessageEvent[]) => void;
    onReaction: (reaction: EmojiReactionEvent) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const seenReactionIds = new Set<string>();
  const mountedAtMs = Date.now() - 4000;

  const unsubRoom = onSnapshot(
    doc(db, 'rooms', roomCode),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onRoom(null);
        return;
      }
      callbacks.onRoom(snap.data() as RoomDocRaw);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `rooms/${roomCode}`);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  const unsubPlayers = onSnapshot(
    query(collection(db, 'rooms', roomCode, 'players'), limit(20)),
    (snap) => {
      const list: RoomPlayerRaw[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          uid: String(raw.uid),
          username: String(raw.username),
          avatarId: sanitizeAvatar(raw.avatarId),
          ready: Boolean(raw.ready),
          online: Boolean(raw.online),
          boardSubmitted: Boolean(raw.boardSubmitted),
          lettersStruckCount: Number(raw.lettersStruckCount ?? 0),
          joinedAtMs: Number(raw.joinedAtMs ?? 0),
          lastSeenAtMs:
            raw.lastSeenAt instanceof Timestamp ? raw.lastSeenAt.toMillis() : Date.now(),
        };
      });
      callbacks.onPlayers(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `rooms/${roomCode}/players`);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  const unsubPrivate = onSnapshot(
    doc(db, 'rooms', roomCode, 'privateBoards', myUid),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onPrivateBoard(null, 0);
        return;
      }
      const d = snap.data();
      callbacks.onPrivateBoard(
        {
          roomCode,
          board: Array.isArray(d.board) ? d.board.map(Number) : [],
          boardSubmitted: Boolean(d.boardSubmitted),
          markedIndices: Array.isArray(d.markedIndices) ? d.markedIndices.map(Number) : [],
          struckLetterIndices: Array.isArray(d.struckLetterIndices) ? d.struckLetterIndices.map(Number) : [],
        },
        Number(d.roundNumber ?? 0)
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `rooms/${roomCode}/privateBoards/${myUid}`);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  const unsubMessages = onSnapshot(
    query(collection(db, 'rooms', roomCode, 'messages'), orderBy('createdAt', 'asc'), limit(50)),
    (snap) => {
      const msgs: ChatMessageEvent[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: String(raw.id),
          uid: String(raw.uid),
          username: String(raw.username),
          avatarId: sanitizeAvatar(raw.avatarId),
          text: String(raw.text),
          timestamp: raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now(),
        };
      });
      callbacks.onMessages(msgs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `rooms/${roomCode}/messages`);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  const unsubReactions = onSnapshot(
    query(collection(db, 'rooms', roomCode, 'reactions'), orderBy('createdAt', 'desc'), limit(15)),
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type !== 'added') return;
        const raw = change.doc.data();
        const id = String(raw.id);
        if (seenReactionIds.has(id)) return;
        seenReactionIds.add(id);
        const ts = raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now();
        if (ts < mountedAtMs) return;
        callbacks.onReaction({
          id,
          uid: String(raw.uid),
          username: String(raw.username),
          avatarId: sanitizeAvatar(raw.avatarId),
          emoji: String(raw.emoji),
          timestamp: ts,
        });
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `rooms/${roomCode}/reactions`);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  return () => {
    unsubRoom();
    unsubPlayers();
    unsubPrivate();
    unsubMessages();
    unsubReactions();
  };
}

export async function clearPrivateBoardOnEnterLobby(roomCode: string, uid: string): Promise<void> {
  const ref = doc(db, 'rooms', roomCode, 'privateBoards', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().boardSubmitted) {
      await setDoc(ref, {
        uid,
        roomCode,
        roundNumber: 0,
        board: [],
        boardSubmitted: false,
        markedIndices: [],
        struckLetterIndices: [],
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Ignore transient lobby reset race
  }
}
