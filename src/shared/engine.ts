import {
  DEFAULT_ROOM_SETTINGS,
  FACTION_LABELS_AR,
  ROLE_DEFINITIONS,
  distributeRoles,
} from './roles.ts';
import type {
  AuthoritativeGameState,
  DayVotesState,
  DeathCause,
  Faction,
  GameMode,
  MatchResultSummary,
  NightActionsState,
  Player,
  PublicEventLog,
  RoleId,
  RoomSettings,
  SanitizedGameView,
  SanitizedPlayerSummary,
  VoteBreakdownEntry,
} from './types.ts';

let eventCounter = 1;
function nextId(prefix: string): string {
  eventCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${eventCounter.toString(36)}`;
}

export function createEmptyNightActions(): NightActionsState {
  return {
    wolfVotes: {},
    whiteWolfTargetId: null,
    doctorTargetId: null,
    bodyguardTargetId: null,
    guardianAngelTargetId: null,
    seerTargetId: null,
    mediumTargetId: null,
    littleGirlPeeked: false,
    witchHealUsedTonight: false,
    witchPoisonTargetId: null,
    cupidPair: null,
    serialKillerTargetId: null,
    arsonistAction: null,
    submittedPlayerIds: [],
  };
}

export function createEmptyDayVotes(): DayVotesState {
  return { votes: {} };
}

export function createInitialGameState(params: {
  roomId: string;
  roomCode: string;
  roomName: string;
  mode: GameMode;
  hostPlayer: { id: string; name: string; avatarId: string };
  settings?: RoomSettings;
  isPrivate?: boolean;
  hasPassword?: boolean;
  passwordHash?: string | null;
}): AuthoritativeGameState {
  return {
    roomId: params.roomId,
    roomCode: params.roomCode,
    roomName: params.roomName,
    mode: params.mode,
    status: 'waiting',
    phase: 'lobby',
    round: 0,
    phaseEndsAt: null,
    settings: params.settings ?? { ...DEFAULT_ROOM_SETTINGS },
    isPrivate: Boolean(params.isPrivate),
    hasPassword: Boolean(params.hasPassword),
    passwordHash: params.passwordHash ?? null,
    kickedPlayerIds: [],
    players: [
      {
        id: params.hostPlayer.id,
        name: params.hostPlayer.name,
        avatarId: params.hostPlayer.avatarId,
        isHost: true,
        isReady: true,
        isConnected: true,
        isAlive: true,
        role: null,
        deathRound: null,
        deathCause: null,
        lastProtectedTargetId: null,
        witchHealUsed: false,
        witchPoisonUsed: false,
        dousedByArsonist: false,
        loverPartnerId: null,
        secretLogs: [],
        isMutedInVoice: true,
        isServerMuted: false,
        isSpeaking: false,
      },
    ],
    nightActions: createEmptyNightActions(),
    nightWolfPreviewTargetId: null,
    dayVotes: createEmptyDayVotes(),
    pendingHunterId: null,
    pendingHunterSourcePhase: null,
    lastNightDeaths: [],
    lastVoteEliminated: null,
    lastVoteBreakdown: [],
    publicEvents: [],
    result: null,
    createdAt: Date.now(),
  };
}

export function addPublicEvent(
  state: AuthoritativeGameState,
  textAr: string,
  tone: PublicEventLog['tone'] = 'neutral',
): void {
  state.publicEvents.unshift({
    id: nextId('evt'),
    round: state.round,
    phase: state.phase,
    textAr,
    tone,
    timestamp: Date.now(),
  });
  if (state.publicEvents.length > 80) {
    state.publicEvents = state.publicEvents.slice(0, 80);
  }
}

export function startMatch(state: AuthoritativeGameState): AuthoritativeGameState {
  if (state.players.length < 4) {
    throw new Error('يجب وجود 4 لاعبين على الأقل لبدء المباراة.');
  }
  const { assignments } = distributeRoles(
    state.players.map((p) => p.id),
    state.settings,
  );

  for (const p of state.players) {
    p.isAlive = true;
    p.role = assignments[p.id];
    p.deathRound = null;
    p.deathCause = null;
    p.lastProtectedTargetId = null;
    p.witchHealUsed = false;
    p.witchPoisonUsed = false;
    p.dousedByArsonist = false;
    p.loverPartnerId = null;
    p.secretLogs = [];
  }

  state.status = 'playing';
  if (state.mode === 'online') {
    state.phase = 'prep';
    state.round = 1;
    state.phaseEndsAt = Date.now() + 15_000;
  } else {
    state.phase = 'night';
    state.round = 1;
    state.phaseEndsAt = null;
  }
  state.nightActions = createEmptyNightActions();
  state.nightWolfPreviewTargetId = null;
  state.dayVotes = createEmptyDayVotes();
  state.pendingHunterId = null;
  state.pendingHunterSourcePhase = null;
  state.lastNightDeaths = [];
  state.lastVoteEliminated = null;
  state.lastVoteBreakdown = [];
  state.publicEvents = [];
  state.result = null;

  addPublicEvent(
    state,
    state.mode === 'online'
      ? `تم توزيع الأدوار السرية على ${state.players.length} لاعبين! راجع دورك ومهمتك خلال مرحلة التحضير قبل حلول الليل الأول.`
      : `بدأت معركة القلعة بمشاركة ${state.players.length} لاعباً. الليلة الأولى: يتعرف كل لاعب على دوره السري وينفّذ قدرته أو يتخطاها.`,
    'hope',
  );
  return state;
}

export function beginNightPhase(state: AuthoritativeGameState): void {
  state.phase = 'night';
  state.nightActions = createEmptyNightActions();
  state.nightWolfPreviewTargetId = null;
  state.lastNightDeaths = [];
  state.phaseEndsAt =
    state.mode === 'online' ? Date.now() + state.settings.nightDurationSec * 1000 : null;
  addPublicEvent(state, `حلّ الظلام على أسوار القلعة — الليلة ${state.round}.`, 'neutral');
}

export function getWolfConsensusTarget(state: AuthoritativeGameState): string | null {
  const aliveWolves = state.players.filter(
    (p) => p.isAlive && (p.role === 'werewolf' || p.role === 'white_wolf'),
  );
  if (aliveWolves.length === 0) return null;

  const chosenTargets: string[] = [];
  for (const wolf of aliveWolves) {
    const tid = state.nightActions.wolfVotes[wolf.id];
    if (!tid) {
      // Every alive wolf must pick a target (if any skipped or didn't pick, no unanimous kill)
      return null;
    }
    chosenTargets.push(tid);
  }

  const uniqueTargets = new Set(chosenTargets);
  if (uniqueTargets.size !== 1) {
    // Conflict in wolf team's target choices -> no one dies
    return null;
  }

  return chosenTargets[0];
}

export function playerHasActiveNightAction(state: AuthoritativeGameState, player: Player): boolean {
  if (!player.isAlive || !player.role) return false;
  switch (player.role) {
    case 'werewolf':
      return true;
    case 'white_wolf':
      return true; // Participates in wolf kill every night, bonus kill on even nights
    case 'seer':
    case 'doctor':
    case 'bodyguard':
    case 'guardian_angel':
    case 'serial_killer':
    case 'arsonist':
    case 'little_girl':
      return true;
    case 'witch':
      return !player.witchHealUsed || !player.witchPoisonUsed;
    case 'cupid':
      return state.round === 1;
    case 'medium':
      return state.round >= 2 && state.players.some((p) => !p.isAlive);
    default:
      return false;
  }
}

export type NightActionPayload =
  | { type: 'wolf_attack'; targetId: string }
  | { type: 'wolf_reopen' }
  | { type: 'white_wolf_kill'; targetId: string | null }
  | { type: 'doctor_protect'; targetId: string }
  | { type: 'bodyguard_guard'; targetId: string }
  | { type: 'guardian_protect'; targetId: string }
  | { type: 'seer_inspect'; targetId: string }
  | { type: 'medium_commune'; targetId: string }
  | { type: 'little_girl_spy' }
  | { type: 'witch_decide'; heal: boolean; poisonTargetId: string | null }
  | { type: 'witch_reopen' }
  | { type: 'cupid_link'; targetAId: string; targetBId: string }
  | { type: 'serial_killer_attack'; targetId: string }
  | { type: 'arsonist_douse'; targetId: string }
  | { type: 'arsonist_ignite' }
  | { type: 'skip' };

export function submitNightAction(
  state: AuthoritativeGameState,
  actorId: string,
  action: NightActionPayload,
): void {
  if (state.phase !== 'night') {
    throw new Error('لا يمكن تنفيذ القدرات الليلية خارج مرحلة الليل.');
  }
  const actor = state.players.find((p) => p.id === actorId);
  if (!actor || !actor.isAlive || !actor.role) {
    throw new Error('هذا اللاعب غير مؤهل لتنفيذ قدرة ليلية.');
  }
  if (action.type !== 'skip' && !playerHasActiveNightAction(state, actor)) {
    throw new Error('دورك لا يمتلك قدرة ليلية فعّالة في هذه الجولة.');
  }

  const assertAliveTarget = (id: string) => {
    const t = state.players.find((p) => p.id === id);
    if (!t || !t.isAlive) {
      throw new Error('يجب اختيار لاعب حي.');
    }
    return t;
  };

  switch (action.type) {
    case 'wolf_attack': {
      if (actor.role !== 'werewolf' && actor.role !== 'white_wolf') {
        throw new Error('لا يمكنك استخدام قدرة الذئاب.');
      }
      const target = assertAliveTarget(action.targetId);
      if (target.role === 'werewolf' || target.role === 'white_wolf') {
        throw new Error('لا يمكن لفريق الذئاب استهداف أحد أفراده في الهجوم الجماعي.');
      }
      state.nightActions.wolfVotes[actor.id] = target.id;
      state.nightWolfPreviewTargetId = getWolfConsensusTarget(state);
      break;
    }
    case 'wolf_reopen': {
      if (actor.role !== 'werewolf' && actor.role !== 'white_wolf') {
        throw new Error('هذه القدرة خاصة بفريق الذئاب.');
      }
      state.nightActions.submittedPlayerIds = state.nightActions.submittedPlayerIds.filter(
        (id) => id !== actor.id,
      );
      return;
    }
    case 'white_wolf_kill': {
      if (actor.role !== 'white_wolf') {
        throw new Error('هذه القدرة خاصة بالذئب الأبيض فقط.');
      }
      if (action.targetId !== null) {
        if (state.round % 2 !== 0) {
          throw new Error('تُفعّل قدرة الذئب الأبيض المستقلة في الليالي الزوجية فقط.');
        }
        const target = assertAliveTarget(action.targetId);
        if (target.id === actor.id) {
          throw new Error('لا يمكنك استهداف نفسك.');
        }
        state.nightActions.whiteWolfTargetId = target.id;
      }
      break;
    }
    case 'doctor_protect': {
      if (actor.role !== 'doctor') throw new Error('هذه القدرة خاصة بالطبيب.');
      const target = assertAliveTarget(action.targetId);
      if (actor.lastProtectedTargetId === target.id) {
        throw new Error('لا يجوز حماية نفس اللاعب في ليلتين متتاليتين.');
      }
      state.nightActions.doctorTargetId = target.id;
      actor.lastProtectedTargetId = target.id;
      break;
    }
    case 'bodyguard_guard': {
      if (actor.role !== 'bodyguard') throw new Error('هذه القدرة خاصة بالحارس الشخصي.');
      const target = assertAliveTarget(action.targetId);
      if (target.id === actor.id) {
        throw new Error('لا يمكن للحارس الشخصي حراسة نفسه.');
      }
      if (actor.lastProtectedTargetId === target.id) {
        throw new Error('لا يجوز حراسة نفس اللاعب ليلتين متتاليتين.');
      }
      state.nightActions.bodyguardTargetId = target.id;
      actor.lastProtectedTargetId = target.id;
      break;
    }
    case 'guardian_protect': {
      if (actor.role !== 'guardian_angel') throw new Error('هذه القدرة خاصة بالملاك الحارس.');
      const target = assertAliveTarget(action.targetId);
      if (actor.lastProtectedTargetId === target.id) {
        throw new Error('لا يجوز مباركة نفس اللاعب ليلتين متتاليتين.');
      }
      state.nightActions.guardianAngelTargetId = target.id;
      actor.lastProtectedTargetId = target.id;
      break;
    }
    case 'seer_inspect': {
      if (actor.role !== 'seer') throw new Error('هذه القدرة خاصة بالعرّاف.');
      if (
        state.nightActions.submittedPlayerIds.includes(actor.id) ||
        state.nightActions.seerTargetId !== null
      ) {
        throw new Error('يستطيع العرّاف رؤية دور لاعب واحد فقط في كل ليلة.');
      }
      const target = assertAliveTarget(action.targetId);
      if (target.id === actor.id) {
        throw new Error('لا يمكنك فحص نفسك.');
      }
      state.nightActions.seerTargetId = target.id;
      if (target.role) {
        const def = ROLE_DEFINITIONS[target.role];
        actor.secretLogs.unshift({
          id: nextId('clue'),
          round: state.round,
          titleAr: `رؤية العرّاف — ${target.name}`,
          detailAr: `دور ${target.name} هو (${def.nameAr}) وينتمي إلى ${FACTION_LABELS_AR[def.faction]}.`,
          revealRole: target.role,
          revealFaction: def.faction,
          targetPlayerId: target.id,
        });
      }
      break;
    }
    case 'medium_commune': {
      if (actor.role !== 'medium') throw new Error('هذه القدرة خاصة بالوسيط.');
      if (state.round < 2) throw new Error('تُفعّل قدرة الوسيط بدءاً من الليلة الثانية.');
      const target = state.players.find((p) => p.id === action.targetId);
      if (!target || target.isAlive) {
        throw new Error('يجب اختيار لاعب ميت للتواصل مع روحه.');
      }
      state.nightActions.mediumTargetId = target.id;
      break;
    }
    case 'little_girl_spy': {
      if (actor.role !== 'little_girl') throw new Error('هذه القدرة خاصة بالفتاة الصغيرة.');
      state.nightActions.littleGirlPeeked = true;
      break;
    }
    case 'witch_decide': {
      if (actor.role !== 'witch') throw new Error('هذه القدرة خاصة بالساحرة.');
      if (action.heal) {
        if (actor.witchHealUsed) throw new Error('تم استهلاك ترياق الحياة مسبقاً.');
        state.nightActions.witchHealUsedTonight = true;
        actor.witchHealUsed = true;
      }
      if (action.poisonTargetId) {
        if (actor.witchPoisonUsed) throw new Error('تم استهلاك ترياق السم مسبقاً.');
        const target = assertAliveTarget(action.poisonTargetId);
        if (target.id === actor.id) throw new Error('لا يمكنك تسميم نفسك.');
        state.nightActions.witchPoisonTargetId = target.id;
        actor.witchPoisonUsed = true;
      }
      break;
    }
    case 'witch_reopen': {
      if (actor.role !== 'witch') throw new Error('هذه القدرة خاصة بالساحرة.');
      if (
        state.nightActions.witchHealUsedTonight ||
        state.nightActions.witchPoisonTargetId !== null
      ) {
        throw new Error('تم استهلاك قرار الساحرة بالفعل هذه الليلة.');
      }
      state.nightActions.submittedPlayerIds = state.nightActions.submittedPlayerIds.filter(
        (id) => id !== actor.id,
      );
      return;
    }
    case 'cupid_link': {
      if (actor.role !== 'cupid') throw new Error('هذه القدرة خاصة بكيوبيد.');
      if (state.round !== 1) throw new Error('يُنفذ ربط العاشقين في الليلة الأولى فقط.');
      const a = assertAliveTarget(action.targetAId);
      const b = assertAliveTarget(action.targetBId);
      if (a.id === b.id) throw new Error('يجب اختيار لاعبين مختلفين.');
      state.nightActions.cupidPair = [a.id, b.id];
      break;
    }
    case 'serial_killer_attack': {
      if (actor.role !== 'serial_killer') throw new Error('هذه القدرة خاصة بالقاتل المتسلسل.');
      const target = assertAliveTarget(action.targetId);
      if (target.id === actor.id) throw new Error('لا يمكنك استهداف نفسك.');
      state.nightActions.serialKillerTargetId = target.id;
      break;
    }
    case 'arsonist_douse': {
      if (actor.role !== 'arsonist') throw new Error('هذه القدرة خاصة بمشعل الحرائق.');
      const target = assertAliveTarget(action.targetId);
      if (target.id === actor.id) throw new Error('لا يمكنك دهن نفسك بالوقود.');
      state.nightActions.arsonistAction = { type: 'douse', targetId: target.id };
      break;
    }
    case 'arsonist_ignite': {
      if (actor.role !== 'arsonist') throw new Error('هذه القدرة خاصة بمشعل الحرائق.');
      state.nightActions.arsonistAction = { type: 'ignite' };
      break;
    }
    case 'skip':
      if (actor.role === 'werewolf' || actor.role === 'white_wolf') {
        delete state.nightActions.wolfVotes[actor.id];
        state.nightWolfPreviewTargetId = getWolfConsensusTarget(state);
      }
      break;
  }

  if (!state.nightActions.submittedPlayerIds.includes(actor.id)) {
    state.nightActions.submittedPlayerIds.push(actor.id);
  }
}

export function getNightProgress(state: AuthoritativeGameState): {
  submittedCount: number;
  totalCount: number;
} {
  const activeActors = state.players.filter((p) => playerHasActiveNightAction(state, p));
  const submittedCount = activeActors.filter((p) =>
    state.nightActions.submittedPlayerIds.includes(p.id),
  ).length;
  return { submittedCount, totalCount: activeActors.length };
}

export function allNightActionsSubmitted(state: AuthoritativeGameState): boolean {
  const activeActors = state.players.filter((p) => playerHasActiveNightAction(state, p));
  return activeActors.every((p) => state.nightActions.submittedPlayerIds.includes(p.id));
}

function killPlayerWithCause(
  state: AuthoritativeGameState,
  playerId: string,
  cause: DeathCause,
  deathsThisStep: Array<{ playerId: string; playerName: string; cause: DeathCause }>,
): void {
  const target = state.players.find((p) => p.id === playerId);
  if (!target || !target.isAlive) return;

  target.isAlive = false;
  target.deathRound = state.round;
  target.deathCause = cause;
  deathsThisStep.push({ playerId: target.id, playerName: target.name, cause });

  // Lovers cascade heartbreak
  if (target.loverPartnerId) {
    const partner = state.players.find((p) => p.id === target.loverPartnerId);
    if (partner && partner.isAlive) {
      partner.isAlive = false;
      partner.deathRound = state.round;
      partner.deathCause = 'heartbreak';
      deathsThisStep.push({
        playerId: partner.id,
        playerName: partner.name,
        cause: 'heartbreak',
      });
    }
  }
}

/**
 * Resolves all conflicting night actions in strict deterministic rule order.
 */
export function resolveNightPhase(state: AuthoritativeGameState): void {
  const na = state.nightActions;
  const deaths: Array<{ playerId: string; playerName: string; cause: DeathCause }> = [];

  // 1. Cupid links lovers (Night 1)
  if (na.cupidPair && state.round === 1) {
    const [idA, idB] = na.cupidPair;
    const pA = state.players.find((p) => p.id === idA);
    const pB = state.players.find((p) => p.id === idB);
    if (pA && pB) {
      pA.loverPartnerId = pB.id;
      pB.loverPartnerId = pA.id;
      pA.secretLogs.unshift({
        id: nextId('clue'),
        round: state.round,
        titleAr: 'ميثاق كيوبيد',
        detailAr: `ارتبط مصيرك باللاعب (${pB.name}). إذا سقط أحدكما سيتبعه الآخر فوراً.`,
        targetPlayerId: pB.id,
      });
      pB.secretLogs.unshift({
        id: nextId('clue'),
        round: state.round,
        titleAr: 'ميثاق كيوبيد',
        detailAr: `ارتبط مصيرك باللاعب (${pA.name}). إذا سقط أحدكما سيتبعه الآخر فوراً.`,
        targetPlayerId: pA.id,
      });
    }
  }

  // 2. Investigative actions (Seer resolves immediately on submit; Medium & Little Girl resolve at night end)

  if (na.mediumTargetId) {
    const medium = state.players.find((p) => p.role === 'medium' && p.isAlive);
    const target = state.players.find((p) => p.id === na.mediumTargetId);
    if (medium && target && target.role) {
      const def = ROLE_DEFINITIONS[target.role];
      medium.secretLogs.unshift({
        id: nextId('clue'),
        round: state.round,
        titleAr: `همس الأرواح — ${target.name}`,
        detailAr: `كشفت الروح عن انتماء ${target.name} إلى ${FACTION_LABELS_AR[def.faction]} (${def.nameAr}).`,
        revealRole: target.role,
        revealFaction: def.faction,
        targetPlayerId: target.id,
      });
    }
  }

  if (na.littleGirlPeeked) {
    const girl = state.players.find((p) => p.role === 'little_girl' && p.isAlive);
    if (girl) {
      const aliveWolves = state.players.filter(
        (p) => p.isAlive && (p.role === 'werewolf' || p.role === 'white_wolf'),
      );
      const aliveOthers = state.players.filter(
        (p) => p.isAlive && p.id !== girl.id && p.role !== 'werewolf' && p.role !== 'white_wolf',
      );
      if (aliveWolves.length > 0 && aliveOthers.length > 0) {
        const w = aliveWolves[Math.floor(Math.random() * aliveWolves.length)];
        const o = aliveOthers[Math.floor(Math.random() * aliveOthers.length)];
        const pair = Math.random() > 0.5 ? [w, o] : [o, w];
        girl.secretLogs.unshift({
          id: nextId('clue'),
          round: state.round,
          titleAr: 'لمحة تجسس ليلية',
          detailAr: `سمعت خطوات مريبة قرب (${pair[0].name}) و(${pair[1].name})؛ أحدهما على الأقل من الذئاب!`,
        });
      }
    }
  }

  // 3. Arsonist douse or ignite
  if (na.arsonistAction?.type === 'douse') {
    const douseTargetId = na.arsonistAction.targetId;
    const target = state.players.find((p) => p.id === douseTargetId);
    if (target && target.isAlive) {
      target.dousedByArsonist = true;
    }
  } else if (na.arsonistAction?.type === 'ignite') {
    for (const p of state.players) {
      if (p.isAlive && p.dousedByArsonist) {
        killPlayerWithCause(state, p.id, 'arsonist_fire', deaths);
      }
    }
  }

  // 4. Resolve directional night attacks against protections
  const wolfTargetId = getWolfConsensusTarget(state);
  const aliveWolvesAtNight = state.players.filter(
    (p) => p.isAlive && (p.role === 'werewolf' || p.role === 'white_wolf'),
  );
  if (wolfTargetId === null && aliveWolvesAtNight.length > 1) {
    for (const w of aliveWolvesAtNight) {
      w.secretLogs.unshift({
        id: nextId('clue'),
        round: state.round,
        titleAr: 'فشل هجوم القطيع',
        detailAr: `لم يتفق جميع الذئاب الأحياء على ضحية واحدة في الليلة ${state.round}، فمرّ الهجوم دون سقوط ضحية.`,
      });
    }
  }
  const bodyguard = state.players.find((p) => p.role === 'bodyguard' && p.isAlive);

  const attemptKill = (targetId: string | null, cause: DeathCause) => {
    if (!targetId) return;
    const target = state.players.find((p) => p.id === targetId);
    if (!target || !target.isAlive) return;

    // Guardian Angel protects against wolves, killers, and poison
    if (na.guardianAngelTargetId === targetId) return;

    // Witch heal saves specifically from the main wolf attack
    if (cause === 'wolf_attack' && na.witchHealUsedTonight) return;

    // Doctor protects against standard physical attacks (not poison or fire)
    if (
      na.doctorTargetId === targetId &&
      (cause === 'wolf_attack' || cause === 'serial_killer' || cause === 'white_wolf_betrayal')
    ) {
      return;
    }

    // Bodyguard intercepts attack on guarded player and sacrifices themselves
    if (
      na.bodyguardTargetId === targetId &&
      bodyguard &&
      bodyguard.isAlive &&
      cause !== 'witch_poison'
    ) {
      killPlayerWithCause(state, bodyguard.id, 'bodyguard_sacrifice', deaths);
      return;
    }

    killPlayerWithCause(state, targetId, cause, deaths);
  };

  attemptKill(wolfTargetId, 'wolf_attack');
  attemptKill(na.whiteWolfTargetId, 'white_wolf_betrayal');
  attemptKill(na.serialKillerTargetId, 'serial_killer');
  attemptKill(na.witchPoisonTargetId, 'witch_poison');

  state.lastNightDeaths = deaths;
  state.lastVoteEliminated = null;

  if (deaths.length === 0) {
    addPublicEvent(state, `أشرقت شمس اليوم ${state.round} بسلام؛ لم يسقط أحد هذه الليلة.`, 'hope');
  } else {
    const names = deaths.map((d) => d.playerName).join('، ');
    addPublicEvent(state, `فقدت القلعة في الليلة ${state.round}: ${names}.`, 'danger');
  }

  // Check if any dying Hunter needs to fire their revenge shot BEFORE checking win condition!
  const fallenHunter = deaths
    .map((d) => state.players.find((p) => p.id === d.playerId))
    .find((p) => p && p.role === 'hunter');

  const anyAliveTargets = state.players.some((p) => p.isAlive);
  if (fallenHunter && anyAliveTargets) {
    state.pendingHunterId = fallenHunter.id;
    state.pendingHunterSourcePhase = 'night';
    state.phase = 'hunter_revenge';
    state.phaseEndsAt = state.mode === 'online' ? Date.now() + 30_000 : null;
    addPublicEvent(
      state,
      `سقط الصياد (${fallenHunter.name})! يملك حق إطلاق رصاصته الأخيرة قبل متابعة اليوم.`,
      'danger',
    );
    return;
  }

  const win = evaluateWinCondition(state);
  if (win) {
    finalizeMatch(state, win);
    return;
  }

  state.phase = 'day_announce';
  state.phaseEndsAt = state.mode === 'online' ? Date.now() + 12_000 : null;
}

export function beginDiscussionPhase(state: AuthoritativeGameState): void {
  state.phase = 'day_discuss';
  state.phaseEndsAt =
    state.mode === 'online' ? Date.now() + state.settings.dayDurationSec * 1000 : null;
}

export function beginVotingPhase(state: AuthoritativeGameState): void {
  state.phase = 'voting';
  state.dayVotes = createEmptyDayVotes();
  state.phaseEndsAt =
    state.mode === 'online' ? Date.now() + state.settings.voteDurationSec * 1000 : null;
  addPublicEvent(state, `بدأ تصويت المحاكمة لليوم ${state.round}.`, 'neutral');
}

export function submitDayVote(
  state: AuthoritativeGameState,
  voterId: string,
  targetId: string | 'skip',
): void {
  if (state.phase !== 'voting') {
    throw new Error('التصويت غير متاح في المرحلة الحالية.');
  }
  const voter = state.players.find((p) => p.id === voterId);
  if (!voter || !voter.isAlive) {
    throw new Error('اللاعبون الأحياء فقط يملكون حق التصويت.');
  }
  if (targetId !== 'skip') {
    const target = state.players.find((p) => p.id === targetId);
    if (!target || !target.isAlive) {
      throw new Error('لا يمكن التصويت على لاعب غير حي.');
    }
  }
  state.dayVotes.votes[voter.id] = targetId;
}

export function allAlivePlayersVoted(state: AuthoritativeGameState): boolean {
  const alive = state.players.filter((p) => p.isAlive);
  return alive.every((p) => state.dayVotes.votes[p.id] !== undefined);
}

export function computeVoteTally(state: AuthoritativeGameState): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const [voterId, targetId] of Object.entries(state.dayVotes.votes)) {
    if (targetId === 'skip') continue;
    const voter = state.players.find((p) => p.id === voterId);
    if (!voter || !voter.isAlive) continue;
    const weight = voter.role === 'mayor' ? 2 : 1;
    tally[targetId] = (tally[targetId] ?? 0) + weight;
  }
  return tally;
}

export function resolveVotingPhase(state: AuthoritativeGameState): void {
  const breakdown: VoteBreakdownEntry[] = state.players
    .filter((p) => p.isAlive)
    .map((voter) => {
      const choice = state.dayVotes.votes[voter.id] ?? 'skip';
      const weight = voter.role === 'mayor' ? 2 : 1;
      const targetPlayer = choice !== 'skip' ? state.players.find((p) => p.id === choice) : null;
      return {
        voterId: voter.id,
        voterName: voter.name,
        targetId: choice,
        targetName: targetPlayer ? targetPlayer.name : 'امتناع',
        weight,
      };
    });
  state.lastVoteBreakdown = breakdown;

  const tally = computeVoteTally(state);
  let topCount = 0;
  let topCandidates: string[] = [];

  for (const [tid, count] of Object.entries(tally)) {
    if (count > topCount) {
      topCount = count;
      topCandidates = [tid];
    } else if (count === topCount && count > 0) {
      topCandidates.push(tid);
    }
  }

  let eliminatedId: string | null = null;
  if (topCandidates.length === 1) {
    eliminatedId = topCandidates[0];
  } else if (topCandidates.length > 1 && state.settings.tieRule === 'mayor_decides') {
    const mayor = state.players.find((p) => p.isAlive && p.role === 'mayor');
    const mayorVote = mayor ? state.dayVotes.votes[mayor.id] : undefined;
    if (mayorVote && mayorVote !== 'skip' && topCandidates.includes(mayorVote)) {
      eliminatedId = mayorVote;
    }
  }

  if (!eliminatedId) {
    state.lastVoteEliminated = null;
    addPublicEvent(
      state,
      topCandidates.length > 1
        ? 'تعادلت الأصوات؛ لم يُقصَ أحد اليوم.'
        : 'امتنع القرويون عن الإقصاء اليوم.',
      'neutral',
    );
    const winAfterSkip = evaluateWinCondition(state);
    if (winAfterSkip) {
      finalizeMatch(state, winAfterSkip);
      return;
    }
    state.round += 1;
    beginNightPhase(state);
    return;
  }

  const deaths: Array<{ playerId: string; playerName: string; cause: DeathCause }> = [];
  killPlayerWithCause(state, eliminatedId, 'village_vote', deaths);
  const eliminated = state.players.find((p) => p.id === eliminatedId)!;
  state.lastVoteEliminated = {
    playerId: eliminated.id,
    playerName: eliminated.name,
    role: eliminated.role!,
  };

  addPublicEvent(
    state,
    `حكمت القلعة بإقصاء (${eliminated.name}) بالتصويت.`,
    'danger',
  );

  // Jester or Tanner special immediate win condition on day vote execution!
  if (eliminated.role === 'jester' || eliminated.role === 'tanner') {
    const roleName = ROLE_DEFINITIONS[eliminated.role].nameAr;
    finalizeMatch(state, {
      winnerFaction: 'independent',
      winnerTitleAr: `انتصار ${roleName} (${eliminated.name})`,
      winReasonAr: `نجح ${eliminated.name} في استدراج القرية لإقصائه عبر التصويت النهاري!`,
      winnerPlayerIds: [eliminated.id],
    });
    return;
  }

  // Pending Hunter shot?
  const fallenHunter = deaths
    .map((d) => state.players.find((p) => p.id === d.playerId))
    .find((p) => p && p.role === 'hunter');
  const anyAliveTargets = state.players.some((p) => p.isAlive);
  if (fallenHunter && anyAliveTargets) {
    state.pendingHunterId = fallenHunter.id;
    state.pendingHunterSourcePhase = 'voting';
    state.phase = 'hunter_revenge';
    state.phaseEndsAt = state.mode === 'online' ? Date.now() + 30_000 : null;
    addPublicEvent(
      state,
      `قبل رحيله، يرفع الصياد (${fallenHunter.name}) بندقيته لاختيار هدف أخير!`,
      'danger',
    );
    return;
  }

  const win = evaluateWinCondition(state);
  if (win) {
    finalizeMatch(state, win);
    return;
  }

  state.round += 1;
  beginNightPhase(state);
}

export function resolveHunterShot(
  state: AuthoritativeGameState,
  hunterId: string,
  targetId: string,
): void {
  if (state.phase !== 'hunter_revenge' || state.pendingHunterId !== hunterId) {
    throw new Error('لا توجد طلقة صياد معلّقة لهذا اللاعب.');
  }
  const target = state.players.find((p) => p.id === targetId);
  if (!target || !target.isAlive) {
    throw new Error('يجب أن يختار الصياد لاعباً حياً.');
  }

  const deaths: Array<{ playerId: string; playerName: string; cause: DeathCause }> = [];
  killPlayerWithCause(state, target.id, 'hunter_shot', deaths);
  addPublicEvent(
    state,
    `أطلق الصياد رصاصته الأخيرة فأردى (${target.name}) قتيلاً!`,
    'danger',
  );

  const sourcePhase = state.pendingHunterSourcePhase;
  state.pendingHunterId = null;
  state.pendingHunterSourcePhase = null;

  const win = evaluateWinCondition(state);
  if (win) {
    finalizeMatch(state, win);
    return;
  }

  if (sourcePhase === 'night') {
    state.phase = 'day_announce';
    state.phaseEndsAt = state.mode === 'online' ? Date.now() + 12_000 : null;
  } else {
    state.round += 1;
    beginNightPhase(state);
  }
}

export function evaluateWinCondition(state: AuthoritativeGameState): MatchResultSummary | null {
  if (state.pendingHunterId) {
    // Never declare win while pending actions can alter the outcome!
    return null;
  }

  const alive = state.players.filter((p) => p.isAlive);
  if (alive.length === 0) {
    return {
      winnerFaction: 'draw',
      winnerTitleAr: 'فناء شامل في القلعة',
      winReasonAr: 'سقط جميع سكان القلعة ولم يتبقَّ أحد على قيد الحياة.',
      winnerPlayerIds: [],
    };
  }

  // Check Lovers cross-faction victory (if exactly 2 alive and they are Cupid Lovers from different factions)
  if (
    alive.length === 2 &&
    alive[0].loverPartnerId === alive[1].id &&
    alive[1].loverPartnerId === alive[0].id
  ) {
    const f0 = ROLE_DEFINITIONS[alive[0].role!].faction;
    const f1 = ROLE_DEFINITIONS[alive[1].role!].faction;
    if (f0 !== f1) {
      return {
        winnerFaction: 'lovers',
        winnerTitleAr: 'انتصار العاشقين',
        winReasonAr: `نجا العاشقان (${alive[0].name} و${alive[1].name}) حتى النهاية رغم انتماءاتهما المتعارضة!`,
        winnerPlayerIds: [alive[0].id, alive[1].id],
      };
    }
  }

  const aliveNormalWolves = alive.filter((p) => p.role === 'werewolf');
  const aliveWhiteWolf = alive.filter((p) => p.role === 'white_wolf');
  const aliveSerialKillers = alive.filter((p) => p.role === 'serial_killer');
  const aliveArsonists = alive.filter((p) => p.role === 'arsonist');
  const aliveVillagers = alive.filter((p) => ROLE_DEFINITIONS[p.role!].faction === 'villagers');

  // Solo killer wins (last survivor or unstoppable 1v1)
  if (alive.length === 1) {
    const sole = alive[0];
    if (sole.role === 'white_wolf' || sole.role === 'serial_killer' || sole.role === 'arsonist') {
      const def = ROLE_DEFINITIONS[sole.role];
      return {
        winnerFaction: 'independent',
        winnerTitleAr: `انتصار ${def.nameAr} (${sole.name})`,
        winReasonAr: `بقي ${sole.name} الناجي الوحيد داخل أسوار القلعة!`,
        winnerPlayerIds: [sole.id],
      };
    }
  }

  // Serial Killer 1v1 against non-killer/non-wolf wins immediately
  if (
    alive.length === 2 &&
    aliveSerialKillers.length === 1 &&
    aliveNormalWolves.length === 0 &&
    aliveWhiteWolf.length === 0 &&
    aliveArsonists.length === 0
  ) {
    const sk = aliveSerialKillers[0];
    return {
      winnerFaction: 'independent',
      winnerTitleAr: `انتصار القاتل المتسلسل (${sk.name})`,
      winReasonAr: `لم يعد أحد قادراً على إيقاف ${sk.name} في القلعة!`,
      winnerPlayerIds: [sk.id],
    };
  }

  const totalHostileThreats =
    aliveNormalWolves.length +
    aliveWhiteWolf.length +
    aliveSerialKillers.length +
    aliveArsonists.length;

  // Villagers win when all wolves and independent killers are eliminated
  if (totalHostileThreats === 0 && aliveVillagers.length > 0) {
    return {
      winnerFaction: 'villagers',
      winnerTitleAr: 'انتصار فريق القرويين',
      winReasonAr: 'تم كشف جميع الذئاب والتهديدات وتطهير القلعة بالكامل.',
      winnerPlayerIds: state.players
        .filter((p) => p.role && ROLE_DEFINITIONS[p.role].faction === 'villagers')
        .map((p) => p.id),
    };
  }

  // Werewolves pack wins if no independent killers/white wolf remain to contest and wolves >= non-wolves
  const nonWolfPackCount = alive.length - aliveNormalWolves.length;
  if (
    aliveNormalWolves.length > 0 &&
    aliveWhiteWolf.length === 0 &&
    aliveSerialKillers.length === 0 &&
    aliveArsonists.length === 0 &&
    aliveNormalWolves.length >= nonWolfPackCount
  ) {
    return {
      winnerFaction: 'wolves',
      winnerTitleAr: 'انتصار فريق الذئاب',
      winReasonAr: 'أحكمت الذئاب سيطرتها على القلعة ولم يعد للقرويين أغلبية تردعهم.',
      winnerPlayerIds: state.players
        .filter((p) => p.role === 'werewolf')
        .map((p) => p.id),
    };
  }

  return null;
}

export function finalizeMatch(state: AuthoritativeGameState, result: MatchResultSummary): void {
  state.status = 'finished';
  state.phase = 'results';
  state.phaseEndsAt = null;
  state.result = result;
  addPublicEvent(state, `${result.winnerTitleAr}: ${result.winReasonAr}`, 'victory');
}

export function getVoicePermission(
  state: AuthoritativeGameState,
  viewer: Player,
): { canSpeak: boolean; canHear: boolean; wolfOnlyNightVoice: boolean; reasonAr: string } {
  if (state.phase === 'lobby' || state.phase === 'results') {
    if (viewer.isServerMuted) {
      return {
        canSpeak: false,
        canHear: true,
        wolfOnlyNightVoice: false,
        reasonAr: 'تم كتم الميكروفون الخاص بك من قِبل مالك الغرفة.',
      };
    }
    return {
      canSpeak: true,
      canHear: true,
      wolfOnlyNightVoice: false,
      reasonAr: 'القناة الصوتية مفتوحة؛ يمكنك السماع فور الدخول والحديث عند فتح المايك.',
    };
  }
  if (state.phase === 'prep') {
    return {
      canSpeak: false,
      canHear: true,
      wolfOnlyNightVoice: false,
      reasonAr: 'مرحلة التحضير: اقرأ دورك ومهمتك بهدوء قبل حلول الليل الأول.',
    };
  }
  if (state.phase === 'night') {
    const isAliveWolf =
      viewer.isAlive && (viewer.role === 'werewolf' || viewer.role === 'white_wolf');
    if (isAliveWolf && (state.settings.allowWolfNightVoice ?? true)) {
      if (viewer.isServerMuted) {
        return {
          canSpeak: false,
          canHear: true,
          wolfOnlyNightVoice: true,
          reasonAr: 'قناة الذئاب الليلية (تم كتم صوتك من قِبل مالك الغرفة).',
        };
      }
      return {
        canSpeak: true,
        canHear: true,
        wolfOnlyNightVoice: true,
        reasonAr: 'قناة همس صوتية سرية بين الذئاب الأحياء فقط.',
      };
    }
    return {
      canSpeak: false,
      canHear: false,
      wolfOnlyNightVoice: false,
      reasonAr: 'يسود الصمت المطبق في القلعة أثناء مرحلة الليل.',
    };
  }
  if (!viewer.isAlive) {
    return {
      canSpeak: false,
      canHear: true,
      wolfOnlyNightVoice: false,
      reasonAr: 'الأرواح المغادرة تستمع للنقاش دون التحدث للأحياء أثناء المباراة.',
    };
  }
  if (viewer.isServerMuted) {
    return {
      canSpeak: false,
      canHear: true,
      wolfOnlyNightVoice: false,
      reasonAr: 'تم كتم الميكروفون الخاص بك من قِبل مالك الغرفة.',
    };
  }
  return {
    canSpeak: true,
    canHear: true,
    wolfOnlyNightVoice: false,
    reasonAr: 'الميكروفون متاح للاعبين الأحياء للنقاش.',
  };
}

/**
 * Produces a strictly secret-isolated state view for a single player.
 */
export function buildSanitizedGameView(
  state: AuthoritativeGameState,
  viewerId: string,
): SanitizedGameView {
  const viewer = state.players.find((p) => p.id === viewerId);
  const viewerRole = viewer?.role ?? null;
  const viewerFaction: Faction | null = viewerRole ? ROLE_DEFINITIONS[viewerRole].faction : null;
  const isGameFinished = state.phase === 'results';
  const viewerIsWolfPack = viewerRole === 'werewolf' || viewerRole === 'white_wolf';

  const voicePermission = viewer
    ? getVoicePermission(state, viewer)
    : {
        canSpeak: false,
        canHear: false,
        wolfOnlyNightVoice: false,
        reasonAr: 'وضع المشاهدة.',
      };

  const players: SanitizedPlayerSummary[] = state.players.map((p) => {
    const isSelf = p.id === viewerId;
    const isFellowWolf = viewerIsWolfPack && (p.role === 'werewolf' || p.role === 'white_wolf');
    const isLoverWithViewer = Boolean(viewer?.loverPartnerId && viewer.loverPartnerId === p.id);
    const canSeeRole = isGameFinished || isSelf || isFellowWolf;
    const revealedRole = canSeeRole ? p.role : null;

    // During night, non-wolves must not see wolf speaking status; wolves see only fellow wolves speaking
    const visibleSpeaking =
      state.phase === 'night'
        ? Boolean(p.isSpeaking && isFellowWolf && voicePermission.wolfOnlyNightVoice)
        : Boolean(p.isSpeaking);

    return {
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      isHost: p.isHost,
      isReady: p.isReady,
      isConnected: p.isConnected,
      isAlive: p.isAlive,
      deathRound: p.deathRound,
      deathCause: p.deathCause,
      isMutedInVoice: p.isMutedInVoice,
      isServerMuted: Boolean(p.isServerMuted),
      isSpeaking: visibleSpeaking,
      visibleRole: revealedRole,
      visibleFaction: revealedRole ? ROLE_DEFINITIONS[revealedRole].faction : null,
      isLoverWithViewer,
    };
  });

  const voteCounts = computeVoteTally(state);
  const nightProgress = getNightProgress(state);

  return {
    roomId: state.roomId,
    roomCode: state.roomCode,
    roomName: state.roomName,
    mode: state.mode,
    status: state.status,
    phase: state.phase,
    round: state.round,
    phaseEndsAt: state.phaseEndsAt,
    settings: state.settings,
    isPrivate: Boolean(state.isPrivate),
    hasPassword: Boolean(state.hasPassword),
    viewerId,
    viewerRole,
    viewerFaction,
    viewerIsAlive: viewer?.isAlive ?? false,
    viewerLastProtectedTargetId: viewer?.lastProtectedTargetId ?? null,
    viewerWitchHealUsed: viewer?.witchHealUsed ?? false,
    viewerWitchPoisonUsed: viewer?.witchPoisonUsed ?? false,
    viewerLoverPartnerId: viewer?.loverPartnerId ?? null,
    viewerSecretLogs: viewer?.secretLogs ?? [],
    viewerHasSubmittedNightAction: state.nightActions.submittedPlayerIds.includes(viewerId),
    nightSubmittedCount: nightProgress.submittedCount,
    nightTotalCount: nightProgress.totalCount,
    viewerVote: state.dayVotes.votes[viewerId] ?? null,
    wolfPreviewTargetIdForWitch:
      viewerRole === 'witch' && viewer?.isAlive && !viewer.witchHealUsed
        ? state.nightWolfPreviewTargetId
        : null,
    wolfTeammateVotes: viewerIsWolfPack ? state.nightActions.wolfVotes : null,
    players,
    voteCounts,
    totalVotesCast: Object.keys(state.dayVotes.votes).length,
    aliveCount: state.players.filter((p) => p.isAlive).length,
    pendingHunterId: state.pendingHunterId,
    lastNightDeaths: state.lastNightDeaths,
    lastVoteEliminated: state.lastVoteEliminated,
    lastVoteBreakdown: state.lastVoteBreakdown ?? [],
    publicEvents: state.publicEvents,
    result: state.result,
    voicePermission,
  };
}
