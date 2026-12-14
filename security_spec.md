# GRIDBINGO Firestore Security Specification

## 1. Data Invariants
1. **Identity & Email Verification**: All Firestore reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: User email addresses are stored exclusively in `/users/{userId}/private/account`, readable and writable only by `userId == request.auth.uid`. Public game profiles in `/publicProfiles/{userId}` contain zero PII and forbid `list` scraping.
3. **Zero Stat Manipulation**: A user cannot arbitrarily increment `gamesPlayed`, `wins`, `secondPlace`, `currentStreak`, or `bestStreak` on `/publicProfiles/{userId}`. Stat updates require an atomic batch creating `/users/{userId}/claimedMatches/{matchId}` backed by an existing immutable `/matches/{matchId}` document where `request.auth.uid in match.participantUids`, and `wins`/`secondPlace` increments must match `winnerUid`/`secondPlaceUid`.
4. **Immutable Match History**: `/matches/{matchId}` allows `create` only once by a verified participant (`createdByUid == request.auth.uid`), with `update` and `delete` permanently denied.
5. **Private Game Boards**: Player number grids never reside in Firestore; they are stored solely in server-authoritative memory/storage and transmitted privately per authenticated socket.
6. **Strict Timestamps & Schema**: All `createdAt`, `updatedAt`, `endedAt`, `addedAt`, and `claimedAt` timestamps must equal `request.time`. All documents enforce strict `hasAll` / `hasOnly` key allowlists and bounded string/list sizes.

## 2. The "Dirty Dozen" Payloads (Adversarial Tests)
1. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempts to create `/publicProfiles/{uid}`. Expected: `PERMISSION_DENIED`.
2. **Ghost / Shadow Field Injection**: Verified user sends `{ ...validProfile, isAdmin: true }` to `/publicProfiles/{uid}`. Expected: `PERMISSION_DENIED`.
3. **Identity Spoofing on Profile**: User A attempts to create `/publicProfiles/userB` or set `uid: 'userB'`. Expected: `PERMISSION_DENIED`.
4. **Initial Stat Inflation**: Verified user creates `/publicProfiles/{uid}` with `wins: 50, gamesPlayed: 50`. Expected: `PERMISSION_DENIED` (initial stats must be `0`).
5. **Arbitrary Stat Update Bypass**: Verified user updates `/publicProfiles/{uid}` changing `wins` without an atomic `claimedMatches/{matchId}` batch. Expected: `PERMISSION_DENIED`.
6. **Duplicate Match Claim**: Verified user attempts to claim the same `matchId` a second time to double-count a win. Expected: `PERMISSION_DENIED`.
7. **Winner Spoofing on Stat Claim**: Non-winner participant claims `wins: existing.wins + 1` for a match where `winnerUid != uid`. Expected: `PERMISSION_DENIED`.
8. **PII Cross-User Read**: User A attempts `get` on `/users/userB/private/account`. Expected: `PERMISSION_DENIED`.
9. **Public Profile Scraping**: User A attempts `list` query on `/publicProfiles`. Expected: `PERMISSION_DENIED`.
10. **Match History Tampering**: Participant attempts `update` or `delete` on `/matches/{matchId}`. Expected: `PERMISSION_DENIED`.
11. **Non-Participant Match Leak**: User C attempts `get` or `list` on `/matches/{matchId}` where `userC` is not in `participantUids`. Expected: `PERMISSION_DENIED`.
12. **Client Timestamp / ID Poisoning**: User submits `createdAt: new Date(0)` or a 500-char document ID to `/matches/{id}`. Expected: `PERMISSION_DENIED`.
