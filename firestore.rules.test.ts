// Security Rules Specification Matrix for Wolf Castle
// Documents expected PERMISSION_DENIED outcomes for the 12 adversarial payloads in security_spec.md

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Cross-user profile read', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-user profile identity spoofing', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow field injection (isAdmin)', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Immutable createdAt mutation', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Client timestamp forgery', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Oversized displayName DoW', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Unverified email write', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Path variable ID poisoning', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Unscoped match list scraping', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Match record ownerId spoofing', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Match record post-creation update', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Invalid enum and negative integer poisoning', expected: 'PERMISSION_DENIED' },
] as const;
