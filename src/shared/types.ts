export type Faction = 'villagers' | 'wolves' | 'independent';

export type RoleId =
  | 'werewolf'
  | 'white_wolf'
  | 'villager'
  | 'seer'
  | 'doctor'
  | 'witch'
  | 'bodyguard'
  | 'mayor'
  | 'hunter'
  | 'cupid'
  | 'guardian_angel'
  | 'medium'
  | 'little_girl'
  | 'arsonist'
  | 'serial_killer'
  | 'jester'
  | 'tanner';

export type GameMode = 'offline' | 'online';

export type GamePhase =
  | 'lobby'
  | 'prep'
  | 'night'
  | 'day_announce'
  | 'day_discuss'
  | 'voting'
  | 'hunter_revenge'
  | 'results';

export type DistributionMode = 'auto' | 'custom';

export type TieRule = 'no_lynch' | 'mayor_decides';

export interface RoleDefinition {
  id: RoleId;
  nameAr: string;
  nameEn: string;
  faction: Faction;
  summaryAr: string;
  abilityAr: string;
  winConditionAr: string;
  hasNightAction: boolean;
  nightPriority: number;
  maxPerMatch: number; // e.g., 1 for unique roles, 20 for villager/werewolf
  minPlayersRecommended: number;
}

export interface RoomSettings {
  distributionMode: DistributionMode;
  enabledRoles: RoleId[];
  roleCounts: Partial<Record<RoleId, number>>;
  wolfCountOverride: number | null;
  allowIndependent: boolean;
  tieRule: TieRule;
  nightDurationSec: number;
  dayDurationSec: number;
  voteDurationSec: number;
  allowWolfNightVoice?: boolean;
}

export interface Player {
  id: string;
  name: string;
  avatarId: string;
  isHost: boolean;
  isReady: boolean;
  isConnected: boolean;
  isAlive: boolean;
  role: RoleId | null;
  deathRound: number | null;
  deathCause: DeathCause | null;
  // Private / role-specific state
  lastProtectedTargetId: string | null;
  witchHealUsed: boolean;
  witchPoisonUsed: boolean;
  dousedByArsonist: boolean;
  loverPartnerId: string | null;
  secretLogs: SecretClue[];
  isMutedInVoice: boolean;
  isServerMuted?: boolean;
  isSpeaking?: boolean;
}

export type DeathCause =
  | 'wolf_attack'
  | 'white_wolf_betrayal'
  | 'serial_killer'
  | 'witch_poison'
  | 'arsonist_fire'
  | 'bodyguard_sacrifice'
  | 'hunter_shot'
  | 'village_vote'
  | 'heartbreak';

export interface SecretClue {
  id: string;
  round: number;
  titleAr: string;
  detailAr: string;
  revealRole?: RoleId;
  revealFaction?: Faction;
  targetPlayerId?: string;
}

export interface PublicEventLog {
  id: string;
  round: number;
  phase: GamePhase;
  textAr: string;
  tone: 'neutral' | 'danger' | 'hope' | 'victory';
  timestamp: number;
}

export interface VoteBreakdownEntry {
  voterId: string;
  voterName: string;
  targetId: string | 'skip';
  targetName: string;
  weight: number;
}

export interface NightActionsState {
  wolfVotes: Record<string, string>; // wolfPlayerId -> targetPlayerId
  whiteWolfTargetId: string | null;
  doctorTargetId: string | null;
  bodyguardTargetId: string | null;
  guardianAngelTargetId: string | null;
  seerTargetId: string | null;
  mediumTargetId: string | null;
  littleGirlPeeked: boolean;
  witchHealUsedTonight: boolean;
  witchPoisonTargetId: string | null;
  cupidPair: [string, string] | null;
  serialKillerTargetId: string | null;
  arsonistAction: { type: 'douse'; targetId: string } | { type: 'ignite' } | null;
  submittedPlayerIds: string[];
}

export interface DayVotesState {
  votes: Record<string, string | 'skip'>; // voterId -> targetId or 'skip'
}

export interface MatchResultSummary {
  winnerFaction: Faction | 'draw' | 'lovers';
  winnerTitleAr: string;
  winReasonAr: string;
  winnerPlayerIds: string[];
}

export interface AuthoritativeGameState {
  roomId: string;
  roomCode: string;
  roomName: string;
  mode: GameMode;
  status: 'waiting' | 'playing' | 'finished';
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  settings: RoomSettings;
  isPrivate?: boolean;
  hasPassword?: boolean;
  passwordHash?: string | null;
  kickedPlayerIds?: string[];
  players: Player[];
  nightActions: NightActionsState;
  nightWolfPreviewTargetId: string | null;
  dayVotes: DayVotesState;
  pendingHunterId: string | null;
  pendingHunterSourcePhase: 'night' | 'voting' | null;
  lastNightDeaths: Array<{ playerId: string; playerName: string; cause: DeathCause }>;
  lastVoteEliminated: { playerId: string; playerName: string; role: RoleId } | null;
  lastVoteBreakdown?: VoteBreakdownEntry[];
  publicEvents: PublicEventLog[];
  result: MatchResultSummary | null;
  createdAt: number;
}

// Sanitized view sent to a specific Online player (never leaks other players' roles while game is active)
export interface SanitizedPlayerSummary {
  id: string;
  name: string;
  avatarId: string;
  isHost: boolean;
  isReady: boolean;
  isConnected: boolean;
  isAlive: boolean;
  deathRound: number | null;
  deathCause: DeathCause | null;
  isMutedInVoice: boolean;
  isServerMuted: boolean;
  isSpeaking: boolean;
  // Revealed ONLY if game finished, OR viewer is allowed to know (fellow wolf / lover / self)
  visibleRole: RoleId | null;
  visibleFaction: Faction | null;
  isLoverWithViewer: boolean;
}

export interface SanitizedGameView {
  roomId: string;
  roomCode: string;
  roomName: string;
  mode: GameMode;
  status: 'waiting' | 'playing' | 'finished';
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  settings: RoomSettings;
  isPrivate: boolean;
  hasPassword: boolean;
  viewerId: string;
  viewerRole: RoleId | null;
  viewerFaction: Faction | null;
  viewerIsAlive: boolean;
  viewerLastProtectedTargetId: string | null;
  viewerWitchHealUsed: boolean;
  viewerWitchPoisonUsed: boolean;
  viewerLoverPartnerId: string | null;
  viewerSecretLogs: SecretClue[];
  viewerHasSubmittedNightAction: boolean;
  nightSubmittedCount: number;
  nightTotalCount: number;
  viewerVote: string | 'skip' | null;
  wolfPreviewTargetIdForWitch: string | null;
  wolfTeammateVotes: Record<string, string> | null;
  players: SanitizedPlayerSummary[];
  voteCounts: Record<string, number>;
  totalVotesCast: number;
  aliveCount: number;
  pendingHunterId: string | null;
  lastNightDeaths: Array<{ playerId: string; playerName: string; cause: DeathCause }>;
  lastVoteEliminated: { playerId: string; playerName: string; role: RoleId } | null;
  lastVoteBreakdown: VoteBreakdownEntry[];
  publicEvents: PublicEventLog[];
  result: MatchResultSummary | null;
  voicePermission: {
    canSpeak: boolean;
    canHear: boolean;
    wolfOnlyNightVoice: boolean;
    reasonAr: string;
  };
}

export interface RoomDirectoryEntry {
  roomId: string;
  roomCode: string;
  roomName: string;
  hostName: string;
  playerCount: number;
  status: 'waiting' | 'playing' | 'finished';
  hasPassword: boolean;
  isViewerMember?: boolean;
}
