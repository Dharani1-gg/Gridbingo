import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AvatarId,
  FinishedMatchSummary,
  FriendRecord,
  MatchHistoryItem,
  UserProfileRecord,
} from '../shared/types';
import { db, handleFirestoreError, OperationType } from './firebase';

const VALID_AVATARS: AvatarId[] = ['fox', 'frog', 'robot', 'cat', 'dino', 'shiba'];

export function sanitizeUsernameForBlueprint(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_ .-]/g, '').slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'Player';
}

function normalizeAvatar(raw: unknown): AvatarId {
  if (typeof raw === 'string' && VALID_AVATARS.includes(raw as AvatarId)) {
    return raw as AvatarId;
  }
  return 'fox';
}

export async function ensureUserProfile(
  user: User,
  preferredUsername?: string,
  preferredAvatar?: AvatarId
): Promise<UserProfileRecord> {
  const uid = user.uid;
  const profilePath = `publicProfiles/${uid}`;
  const privatePath = `users/${uid}/private/account`;

  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    if (snap.exists()) {
      const data = snap.data();
      // Keep private account email synced if needed
      try {
        const privSnap = await getDoc(doc(db, 'users', uid, 'private', 'account'));
        if (!privSnap.exists() && user.email) {
          await setDoc(doc(db, 'users', uid, 'private', 'account'), {
            uid,
            email: user.email.slice(0, 254),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking private sync
      }

      return {
        uid: String(data.uid),
        username: String(data.username),
        avatarId: normalizeAvatar(data.avatarId),
        gamesPlayed: Number(data.gamesPlayed ?? 0),
        wins: Number(data.wins ?? 0),
        secondPlace: Number(data.secondPlace ?? 0),
        currentStreak: Number(data.currentStreak ?? 0),
        bestStreak: Number(data.bestStreak ?? 0),
        lastMatchId: String(data.lastMatchId ?? ''),
      };
    }

    const baseName =
      preferredUsername ||
      user.displayName ||
      (user.email ? user.email.split('@')[0] : 'Player');
    const username = sanitizeUsernameForBlueprint(baseName);
    const avatarId = normalizeAvatar(preferredAvatar || VALID_AVATARS[uid.charCodeAt(0) % VALID_AVATARS.length]);

    await setDoc(doc(db, 'publicProfiles', uid), {
      uid,
      username,
      avatarId,
      gamesPlayed: 0,
      wins: 0,
      secondPlace: 0,
      currentStreak: 0,
      bestStreak: 0,
      lastMatchId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (user.email) {
      try {
        await setDoc(doc(db, 'users', uid, 'private', 'account'), {
          uid,
          email: user.email.slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, privatePath);
      }
    }

    return {
      uid,
      username,
      avatarId,
      gamesPlayed: 0,
      wins: 0,
      secondPlace: 0,
      currentStreak: 0,
      bestStreak: 0,
      lastMatchId: '',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function fetchPublicProfile(uid: string): Promise<UserProfileRecord | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  const path = `publicProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid),
      username: String(d.username),
      avatarId: normalizeAvatar(d.avatarId),
      gamesPlayed: Number(d.gamesPlayed ?? 0),
      wins: Number(d.wins ?? 0),
      secondPlace: Number(d.secondPlace ?? 0),
      currentStreak: Number(d.currentStreak ?? 0),
      bestStreak: Number(d.bestStreak ?? 0),
      lastMatchId: String(d.lastMatchId ?? ''),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateUserProfile(
  uid: string,
  username: string,
  avatarId: AvatarId
): Promise<void> {
  const cleanName = sanitizeUsernameForBlueprint(username);
  const path = `publicProfiles/${uid}`;
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      username: cleanName,
      avatarId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchFriendsList(uid: string): Promise<FriendRecord[]> {
  const path = `users/${uid}/friends`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'friends'), limit(50)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        friendUid: String(d.friendUid),
        username: String(d.username),
        avatarId: normalizeAvatar(d.avatarId),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addFriendByUid(myUid: string, friendUid: string): Promise<UserProfileRecord> {
  const cleanFriendUid = friendUid.trim();
  if (!cleanFriendUid || cleanFriendUid === myUid) {
    throw new Error('Enter a valid friend User ID (cannot be your own ID).');
  }
  const target = await fetchPublicProfile(cleanFriendUid);
  if (!target) {
    throw new Error('No GRIDBINGO player found with that User ID.');
  }

  const path = `users/${myUid}/friends/${cleanFriendUid}`;
  try {
    const existing = await getDoc(doc(db, 'users', myUid, 'friends', cleanFriendUid));
    if (!existing.exists()) {
      await setDoc(doc(db, 'users', myUid, 'friends', cleanFriendUid), {
        friendUid: target.uid,
        username: target.username,
        avatarId: target.avatarId,
        addedAt: serverTimestamp(),
      });
    }
    return target;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeFriend(myUid: string, friendUid: string): Promise<void> {
  const path = `users/${myUid}/friends/${friendUid}`;
  try {
    await deleteDoc(doc(db, 'users', myUid, 'friends', friendUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchFriendsLeaderboard(myUid: string): Promise<UserProfileRecord[]> {
  const [selfProfile, friends] = await Promise.all([
    fetchPublicProfile(myUid),
    fetchFriendsList(myUid),
  ]);

  const friendProfiles = await Promise.all(
    friends.map(async (f) => {
      try {
        return await fetchPublicProfile(f.friendUid);
      } catch {
        return null;
      }
    })
  );

  const combined = new Map<string, UserProfileRecord>();
  if (selfProfile) combined.set(selfProfile.uid, selfProfile);
  for (const fp of friendProfiles) {
    if (fp) combined.set(fp.uid, fp);
  }

  return Array.from(combined.values()).sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    const rateA = a.gamesPlayed > 0 ? a.wins / a.gamesPlayed : 0;
    const rateB = b.gamesPlayed > 0 ? b.wins / b.gamesPlayed : 0;
    if (rateB !== rateA) return rateB - rateA;
    if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
    return b.gamesPlayed - a.gamesPlayed;
  });
}

export async function fetchMatchHistory(uid: string): Promise<MatchHistoryItem[]> {
  const path = 'matches';
  try {
    const q = query(
      collection(db, 'matches'),
      where('participantUids', 'array-contains', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const items: MatchHistoryItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const createdAtMs = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
      const endedAtMs = d.endedAt instanceof Timestamp ? d.endedAt.toMillis() : createdAtMs;
      return {
        matchId: String(d.matchId),
        roomCode: String(d.roomCode),
        word: String(d.word),
        gridSize: Number(d.gridSize),
        winnerUid: String(d.winnerUid),
        winnerUsername: String(d.winnerUsername),
        winnerAvatarId: normalizeAvatar(d.winnerAvatarId),
        secondPlaceUid: String(d.secondPlaceUid ?? ''),
        participantUids: Array.isArray(d.participantUids) ? d.participantUids.map(String) : [],
        participants: Array.isArray(d.participants) ? d.participants : [],
        durationSeconds: Number(d.durationSeconds ?? 0),
        totalAnnouncements: Number(d.totalAnnouncements ?? 0),
        createdByUid: String(d.createdByUid ?? ''),
        createdAtMs,
        endedAtMs,
      };
    });

    return items.sort((a, b) => b.endedAtMs - a.endedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function persistMatchAndClaimStats(
  myUid: string,
  summary: FinishedMatchSummary
): Promise<boolean> {
  const matchRef = doc(db, 'matches', summary.matchId);
  const claimRef = doc(db, 'users', myUid, 'claimedMatches', summary.matchId);
  const profileRef = doc(db, 'publicProfiles', myUid);

  // Check if already claimed
  try {
    const alreadyClaimed = await getDoc(claimRef);
    if (alreadyClaimed.exists()) {
      return false;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${myUid}/claimedMatches/${summary.matchId}`);
  }

  // Winner creates the immutable match document if it doesn't exist yet
  let matchExists = false;
  try {
    const snap = await getDoc(matchRef);
    matchExists = snap.exists();
  } catch {
    matchExists = false;
  }

  if (!matchExists && myUid === summary.createdByUid) {
    try {
      await setDoc(matchRef, {
        matchId: summary.matchId,
        roomCode: summary.roomCode,
        word: summary.word,
        gridSize: summary.gridSize,
        winnerUid: summary.winnerUid,
        winnerUsername: sanitizeUsernameForBlueprint(summary.winnerUsername),
        winnerAvatarId: normalizeAvatar(summary.winnerAvatarId),
        secondPlaceUid: summary.secondPlaceUid || '',
        participantUids: summary.participantUids.slice(0, 12),
        participants: summary.participants.slice(0, 12),
        durationSeconds: Math.max(0, Math.round(summary.durationSeconds)),
        totalAnnouncements: Math.max(1, Math.round(summary.totalAnnouncements)),
        createdByUid: myUid,
        createdAt: serverTimestamp(),
        endedAt: serverTimestamp(),
      });
      matchExists = true;
    } catch (err) {
      // If another request created it concurrently, re-check below
      try {
        const recheck = await getDoc(matchRef);
        matchExists = recheck.exists();
      } catch {
        handleFirestoreError(err, OperationType.CREATE, `matches/${summary.matchId}`);
      }
    }
  }

  // Wait briefly if another player (the winner) is creating the match doc
  if (!matchExists) {
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        const snap = await getDoc(matchRef);
        if (snap.exists()) {
          matchExists = true;
          break;
        }
      } catch {
        // Keep waiting for creator to write
      }
    }
  }

  if (!matchExists) {
    return false;
  }

  const profile = await fetchPublicProfile(myUid);
  if (!profile) return false;

  const won = summary.winnerUid === myUid;
  const second = summary.secondPlaceUid === myUid;
  const nextGames = profile.gamesPlayed + 1;
  const nextWins = profile.wins + (won ? 1 : 0);
  const nextSecond = profile.secondPlace + (second ? 1 : 0);
  const nextStreak = won ? profile.currentStreak + 1 : 0;
  const nextBest = won && nextStreak > profile.bestStreak ? nextStreak : profile.bestStreak;

  const batch = writeBatch(db);
  batch.set(claimRef, {
    matchId: summary.matchId,
    uid: myUid,
    won,
    secondPlace: second,
    claimedAt: serverTimestamp(),
  });
  batch.update(profileRef, {
    gamesPlayed: nextGames,
    wins: nextWins,
    secondPlace: nextSecond,
    currentStreak: nextStreak,
    bestStreak: nextBest,
    lastMatchId: summary.matchId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicProfiles/${myUid}`);
  }
}
