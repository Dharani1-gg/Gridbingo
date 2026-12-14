/**
 * Adversarial Firestore security rule verification specification for GRIDBINGO.
 * Intended for execution with @firebase/rules-unit-testing against the Firebase Emulator Suite.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Reject unverified email profile creation',
    collection: '/publicProfiles/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Reject shadow field isAdmin on publicProfiles',
    collection: '/publicProfiles/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Reject cross-user identity spoofing on publicProfiles',
    collection: '/publicProfiles/victimUid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Reject non-zero initial stats on profile creation',
    collection: '/publicProfiles/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Reject unbacked stat increment without claimedMatches batch',
    collection: '/publicProfiles/{uid}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Reject duplicate match claim for already-claimed matchId',
    collection: '/users/{uid}/claimedMatches/{matchId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Reject winner stat increment by non-winner participant',
    collection: '/publicProfiles/{uid}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Reject cross-user read of private PII account document',
    collection: '/users/{otherUid}/private/account',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Reject list scraping on publicProfiles',
    collection: '/publicProfiles',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Reject update or delete on immutable match records',
    collection: '/matches/{matchId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Reject match record read by non-participant user',
    collection: '/matches/{matchId}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Reject forged client timestamp or oversized document ID',
    collection: '/matches/{poisonId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
] as const;
