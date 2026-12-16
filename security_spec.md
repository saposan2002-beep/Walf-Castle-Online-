# Wolf Castle Security Specification

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, or updated by the verified authenticated owner whose `request.auth.uid == userId` and `data.uid == userId`.
2. `UserProfile` documents cannot have shadow fields (`isAdmin`, `role`, etc.), immutable fields (`uid`, `createdAt`) cannot change after creation, and `createdAt`/`updatedAt` must strictly equal `request.time`.
3. A `MatchRecord` document at `/matches/{matchId}` can only be read, listed, created, or deleted by the verified authenticated owner whose `ownerId == request.auth.uid`.
4. `MatchRecord` documents are immutable once written (`allow update: if false`), preventing tampering with win/loss history.
5. All string fields enforce explicit `.size()` bounds and ID path variables pass `isValidId(...)`.

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-user profile read**: User B attempts `get(/users/userA)` -> `PERMISSION_DENIED`.
2. **Cross-user profile write / identity spoofing**: User B attempts `set(/users/userA, { uid: "userA", ... })` -> `PERMISSION_DENIED`.
3. **Shadow field injection on profile**: User A creates `/users/userA` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Immutable `createdAt` tampering on update**: User A updates `/users/userA` changing `createdAt` -> `PERMISSION_DENIED`.
5. **Client timestamp forgery**: User A creates `/users/userA` with past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
6. **Oversized display name DoW attack**: User A sets `displayName` to 500 chars (>40) -> `PERMISSION_DENIED`.
7. **Unverified email write**: User with `email_verified: false` writes `/users/userA` -> `PERMISSION_DENIED`.
8. **ID poisoning**: Client writes `/users/../../evil` or 200-char doc ID -> `PERMISSION_DENIED`.
9. **Unscoped match list scraping**: User B runs `list(/matches)` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
10. **Match record spoofing**: User B creates `/matches/m1` with `ownerId: "userA"` -> `PERMISSION_DENIED`.
11. **Match history tampering**: User A attempts `update(/matches/m1, { won: true })` -> `PERMISSION_DENIED`.
12. **Invalid enum / negative integer poisoning**: User A creates `/matches/m1` with `winnerFaction: "hacked"` or `playerCount: -5` -> `PERMISSION_DENIED`.
