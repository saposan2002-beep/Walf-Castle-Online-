import type { Faction, RoleDefinition, RoleId, RoomSettings } from './types.ts';

export const ROLE_DEFINITIONS: Record<RoleId, RoleDefinition> = {
  werewolf: {
    id: 'werewolf',
    nameAr: 'الذئب',
    nameEn: 'Werewolf',
    faction: 'wolves',
    summaryAr: 'صياد الليل المندمج بين القرويين نهاراً.',
    abilityAr: 'يتفق مع بقية الذئاب ليلاً لاختيار ضحية للهجوم عليها.',
    winConditionAr: 'يتفوق عدد الذئاب أو يتساوى مع الأحياء مع زوال التهديدات المستقلة.',
    hasNightAction: true,
    nightPriority: 40,
    maxPerMatch: 8,
    minPlayersRecommended: 4,
  },
  white_wolf: {
    id: 'white_wolf',
    nameAr: 'الذئب الأبيض',
    nameEn: 'White Wolf',
    faction: 'independent',
    summaryAr: 'ذئب منبوذ يخفي خيانة مزدوجة داخل القطيع.',
    abilityAr: 'يشارك الذئاب هجومهم، وفي الليالي الزوجية يستطيع قتل لاعب آخر بما فيهم الذئاب.',
    winConditionAr: 'يفوز وحده إذا بقي آخر ناجٍ في القلعة.',
    hasNightAction: true,
    nightPriority: 45,
    maxPerMatch: 1,
    minPlayersRecommended: 7,
  },
  villager: {
    id: 'villager',
    nameAr: 'القروي',
    nameEn: 'Villager',
    faction: 'villagers',
    summaryAr: 'مواطن شجاع يعتمد على الفراسة وكشف التناقضات.',
    abilityAr: 'لا يملك قدرة ليلية؛ قوته في التحليل والنقاش والتصويت الحاسم.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: false,
    nightPriority: 99,
    maxPerMatch: 20,
    minPlayersRecommended: 4,
  },
  seer: {
    id: 'seer',
    nameAr: 'العرّاف',
    nameEn: 'Seer',
    faction: 'villagers',
    summaryAr: 'بصيرة القرية التي تخترق أقنعة الخداع.',
    abilityAr: 'يفحص لاعباً واحداً كل ليلة ليكتشف هويته الحقيقية وانتماءه.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: true,
    nightPriority: 20,
    maxPerMatch: 1,
    minPlayersRecommended: 4,
  },
  doctor: {
    id: 'doctor',
    nameAr: 'الطبيب',
    nameEn: 'Doctor',
    faction: 'villagers',
    summaryAr: 'حامي الأرواح تحت جنح الظلام.',
    abilityAr: 'يحمي لاعباً من الموت ليلاً، ولا يجوز حماية الشخص نفسه ليلتين متتاليتين.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: true,
    nightPriority: 15,
    maxPerMatch: 2,
    minPlayersRecommended: 4,
  },
  witch: {
    id: 'witch',
    nameAr: 'الساحرة',
    nameEn: 'Witch',
    faction: 'villagers',
    summaryAr: 'صاحبة القارورتين: إكسير الحياة وترياق السم.',
    abilityAr: 'ترى ضحية الذئاب ليلاً؛ تملك جرعة إنقاذ واحدة وجرعة سم واحدة طوال المباراة.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: true,
    nightPriority: 50,
    maxPerMatch: 1,
    minPlayersRecommended: 6,
  },
  bodyguard: {
    id: 'bodyguard',
    nameAr: 'الحارس الشخصي',
    nameEn: 'Bodyguard',
    faction: 'villagers',
    summaryAr: 'درع بشري يفتدي الأبرياء بروحه.',
    abilityAr: 'يحرس لاعباً غير نفسه؛ إن تعرض المحروس لهجوم ليلي يموت الحارس بدلاً منه.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: true,
    nightPriority: 16,
    maxPerMatch: 1,
    minPlayersRecommended: 6,
  },
  mayor: {
    id: 'mayor',
    nameAr: 'العمدة',
    nameEn: 'Mayor',
    faction: 'villagers',
    summaryAr: 'زعيم القلعة صاحب الكلمة المرجحة.',
    abilityAr: 'يمتلك صوتاً مضاعفاً (بقيمة صوتين) أثناء مرحلة التصويت النهارية.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: false,
    nightPriority: 99,
    maxPerMatch: 1,
    minPlayersRecommended: 6,
  },
  hunter: {
    id: 'hunter',
    nameAr: 'الصياد',
    nameEn: 'Hunter',
    faction: 'villagers',
    summaryAr: 'قناص لا يسقط دون أن يرد الصاع.',
    abilityAr: 'عند موته ليلاً أو بالتصويت، يطلق رصاصة أخيرة تُقصي لاعباً حياً يختاره فوراً.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: false,
    nightPriority: 99,
    maxPerMatch: 1,
    minPlayersRecommended: 5,
  },
  cupid: {
    id: 'cupid',
    nameAr: 'كيوبيد',
    nameEn: 'Cupid',
    faction: 'villagers',
    summaryAr: 'ناظم الأقدار الذي يربط مصير روحين.',
    abilityAr: 'في الليلة الأولى فقط يربط لاعبين بميثاق حب؛ إذا مات أحدهما مات الآخر فوراً.',
    winConditionAr: 'فوز القرويين، أو فوز العاشقين معاً إذا كانا من فريقين متعارضين.',
    hasNightAction: true,
    nightPriority: 5,
    maxPerMatch: 1,
    minPlayersRecommended: 6,
  },
  guardian_angel: {
    id: 'guardian_angel',
    nameAr: 'الملاك الحارس',
    nameEn: 'Guardian Angel',
    faction: 'villagers',
    summaryAr: 'نور سماوي يرد الأذى والسموم.',
    abilityAr: 'يبارك لاعباً ليلاً لحمايته من هجمات الذئاب والسموم، دون تكرار الهدف ليلتين متتاليتين.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: true,
    nightPriority: 14,
    maxPerMatch: 1,
    minPlayersRecommended: 7,
  },
  medium: {
    id: 'medium',
    nameAr: 'الوسيط',
    nameEn: 'Medium',
    faction: 'villagers',
    summaryAr: 'مخاطب الأرواح التي غادرت أسوار القلعة.',
    abilityAr: 'بدءاً من الليلة الثانية، يتواصل مع لاعب ميت ليكتشف فريقه الحقيقي.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: true,
    nightPriority: 25,
    maxPerMatch: 1,
    minPlayersRecommended: 7,
  },
  little_girl: {
    id: 'little_girl',
    nameAr: 'الفتاة الصغيرة',
    nameEn: 'Little Girl',
    faction: 'villagers',
    summaryAr: 'عيون خفية تتسلل في الممرات المظلمة.',
    abilityAr: 'تتجسس ليلاً لتحصل على دليل استنتاجي حول هوية أحد المشتبه بهم أو الأبرياء.',
    winConditionAr: 'إقصاء جميع الذئاب والقتلة المستقلين.',
    hasNightAction: true,
    nightPriority: 60,
    maxPerMatch: 1,
    minPlayersRecommended: 6,
  },
  arsonist: {
    id: 'arsonist',
    nameAr: 'مشعل الحرائق',
    nameEn: 'Arsonist',
    faction: 'independent',
    summaryAr: 'خبير متفجرات يحيك دماراً صامتاً.',
    abilityAr: 'يدهن لاعباً بالوقود ليلاً، أو يختار الإشعال لإحراق جميع المدهونين دفعة واحدة متجاوزاً الحماية.',
    winConditionAr: 'يفوز وحده إذا تخلّص من جميع الخصوم وبقي الأخير.',
    hasNightAction: true,
    nightPriority: 55,
    maxPerMatch: 1,
    minPlayersRecommended: 8,
  },
  serial_killer: {
    id: 'serial_killer',
    nameAr: 'القاتل المتسلسل',
    nameEn: 'Serial Killer',
    faction: 'independent',
    summaryAr: 'ذئب منفرد لا يرحم قروياً ولا ذئباً.',
    abilityAr: 'يختار ضحية خاصة كل ليلة للقضاء عليها بمعزل عن فريق الذئاب.',
    winConditionAr: 'يفوز وحده إذا بقي آخر ناجٍ في القلعة.',
    hasNightAction: true,
    nightPriority: 48,
    maxPerMatch: 1,
    minPlayersRecommended: 7,
  },
  jester: {
    id: 'jester',
    nameAr: 'المهرج',
    nameEn: 'Jester',
    faction: 'independent',
    summaryAr: 'ماكر يعشق إثارة الشكوك حول نفسه.',
    abilityAr: 'يتلاعب بنقاشات النهار لإقناع القرية بالتصويت ضده وإعدامه.',
    winConditionAr: 'يفوز فوراً إذا أُخرج عن طريق تصويت النهار.',
    hasNightAction: false,
    nightPriority: 99,
    maxPerMatch: 1,
    minPlayersRecommended: 5,
  },
  tanner: {
    id: 'tanner',
    nameAr: 'الدباغ',
    nameEn: 'Tanner',
    faction: 'independent',
    summaryAr: 'منعزل يئس من حياة القلعة ويبحث عن نهايته.',
    abilityAr: 'يستدرج أصوات اللاعبين ليتم إقصاؤه في تصويت النهار.',
    winConditionAr: 'يفوز إذا تم إقصاؤه عبر تصويت النهار.',
    hasNightAction: false,
    nightPriority: 99,
    maxPerMatch: 1,
    minPlayersRecommended: 5,
  },
};

export const ALL_ROLE_IDS = Object.keys(ROLE_DEFINITIONS) as RoleId[];

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  distributionMode: 'auto',
  enabledRoles: [
    'werewolf',
    'villager',
    'seer',
    'doctor',
    'witch',
    'hunter',
    'bodyguard',
    'mayor',
    'cupid',
    'jester',
    'serial_killer',
  ],
  roleCounts: {
    werewolf: 2,
    seer: 1,
    doctor: 1,
    villager: 2,
  },
  wolfCountOverride: null,
  allowIndependent: true,
  tieRule: 'no_lynch',
  nightDurationSec: 45,
  dayDurationSec: 90,
  voteDurationSec: 45,
  allowWolfNightVoice: true,
};

export const FACTION_LABELS_AR: Record<Faction | 'draw' | 'lovers', string> = {
  villagers: 'فريق القرويين',
  wolves: 'فريق الذئاب',
  independent: 'الشخصيات المستقلة',
  lovers: 'ثنائي العاشقين',
  draw: 'تعادل مصيري',
};

/**
 * Cryptographically unbiased Fisher-Yates shuffle.
 */
export function secureShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  const cryptoObj = globalThis.crypto;
  for (let i = arr.length - 1; i > 0; i--) {
    let j: number;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      const maxValid = Math.floor(0xffffffff / (i + 1)) * (i + 1);
      do {
        cryptoObj.getRandomValues(buf);
      } while (buf[0] >= maxValid);
      j = buf[0] % (i + 1);
    } else {
      j = Math.floor(Math.random() * (i + 1));
    }
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export interface RoleDistributionResult {
  assignments: Record<string, RoleId>;
  rolePool: RoleId[];
  summaryCounts: Partial<Record<RoleId, number>>;
}

const VILLAGER_SPECIAL_PRIORITY: RoleId[] = [
  'seer',
  'doctor',
  'witch',
  'hunter',
  'bodyguard',
  'mayor',
  'cupid',
  'guardian_angel',
  'medium',
  'little_girl',
];

const INDEPENDENT_SOLO_POOL: RoleId[] = [
  'jester',
  'serial_killer',
  'arsonist',
  'tanner',
];

/**
 * Computes the exact non-overlapping role pool for `totalPlayers` respecting room settings.
 */
export function buildRolePool(totalPlayers: number, settings: RoomSettings): RoleId[] {
  if (!Number.isInteger(totalPlayers) || totalPlayers < 4) {
    throw new Error('يجب أن يكون عدد اللاعبين 4 على الأقل لبدء المباراة.');
  }
  if (totalPlayers > 30) {
    throw new Error('الحد الأقصى لعدد اللاعبين في الغرفة هو 30 لاعباً.');
  }

  const enabledSet = new Set<RoleId>(settings.enabledRoles.length > 0 ? settings.enabledRoles : ['werewolf', 'villager', 'seer', 'doctor']);
  // Ensure villagers & werewolves remain structurally possible
  enabledSet.add('villager');

  const pool: RoleId[] = [];

  if (settings.distributionMode === 'custom') {
    // Respect exact counts configured by room host for enabled roles
    for (const roleId of ALL_ROLE_IDS) {
      if (!enabledSet.has(roleId)) continue;
      const requested = Math.max(0, Math.floor(settings.roleCounts[roleId] ?? 0));
      const capped = Math.min(requested, ROLE_DEFINITIONS[roleId].maxPerMatch);
      for (let i = 0; i < capped; i++) {
        pool.push(roleId);
      }
    }

    // Ensure at least 1 threat role (werewolf/white_wolf/killer) exists
    const hasThreat = pool.some(
      (r) => r === 'werewolf' || r === 'white_wolf' || r === 'serial_killer' || r === 'arsonist',
    );
    if (!hasThreat) {
      pool.push('werewolf');
    }

    // Trim if excess
    while (pool.length > totalPlayers) {
      const villagerIdx = pool.lastIndexOf('villager');
      if (villagerIdx !== -1) {
        pool.splice(villagerIdx, 1);
        continue;
      }
      // Trim lowest-priority non-core role
      const trimIdx = pool.findIndex((r) => r !== 'werewolf' && r !== 'seer');
      if (trimIdx !== -1) {
        pool.splice(trimIdx, 1);
      } else {
        pool.pop();
      }
    }

    // Fill remaining slots with Villagers (and ensure at least 1 non-threat villager-side player)
    while (pool.length < totalPlayers) {
      pool.push('villager');
    }

    return pool;
  }

  // AUTO BALANCED DISTRIBUTION MODE
  let targetWolves: number;
  if (settings.wolfCountOverride !== null && settings.wolfCountOverride > 0) {
    targetWolves = Math.min(settings.wolfCountOverride, Math.max(1, Math.floor((totalPlayers - 1) / 2)));
  } else {
    if (totalPlayers <= 5) targetWolves = 1;
    else if (totalPlayers <= 9) targetWolves = 2;
    else if (totalPlayers <= 13) targetWolves = 3;
    else targetWolves = Math.max(3, Math.floor(totalPlayers / 4));
  }

  const whiteWolfEnabled = enabledSet.has('white_wolf') && totalPlayers >= 6;
  const normalWolfEnabled = enabledSet.has('werewolf');

  if (whiteWolfEnabled && (targetWolves >= 2 || !normalWolfEnabled)) {
    pool.push('white_wolf');
    for (let i = 1; i < targetWolves; i++) {
      pool.push('werewolf');
    }
  } else {
    for (let i = 0; i < targetWolves; i++) {
      pool.push('werewolf');
    }
  }

  // Independent roles (optional, balanced by player count)
  if (settings.allowIndependent && totalPlayers >= 5) {
    const enabledIndependents = INDEPENDENT_SOLO_POOL.filter((r) => enabledSet.has(r));
    if (enabledIndependents.length > 0) {
      const shuffledIndep = secureShuffle(enabledIndependents);
      const maxIndep = totalPlayers >= 11 ? 2 : 1;
      // Leave ample room for villagers
      const allowedIndep = Math.min(maxIndep, shuffledIndep.length, Math.max(0, totalPlayers - pool.length - 3));
      for (let i = 0; i < allowedIndep; i++) {
        pool.push(shuffledIndep[i]);
      }
    }
  }

  // Villager special roles from enabled list
  const remainingSlots = totalPlayers - pool.length;
  // Reserve at least 1 regular villager when totalPlayers >= 6 unless not enough specials
  const enabledSpecials = VILLAGER_SPECIAL_PRIORITY.filter((r) => enabledSet.has(r));
  const reservedPlainVillagers = totalPlayers >= 6 ? Math.max(1, Math.floor(remainingSlots * 0.3)) : 0;
  const maxSpecialSlots = Math.max(0, remainingSlots - reservedPlainVillagers);

  for (let i = 0; i < enabledSpecials.length && pool.length < totalPlayers - reservedPlainVillagers && i < maxSpecialSlots; i++) {
    pool.push(enabledSpecials[i]);
  }

  // Fill remaining slots with standard Villagers
  while (pool.length < totalPlayers) {
    pool.push('villager');
  }

  return pool;
}

/**
 * Securely assigns a secret, non-overlapping role to every unique player ID.
 */
export function distributeRoles(playerIds: readonly string[], settings: RoomSettings): RoleDistributionResult {
  const uniqueIds = Array.from(new Set(playerIds));
  if (uniqueIds.length !== playerIds.length) {
    throw new Error('تم اكتشاف معرفات لاعبين مكررة أثناء توزيع الأدوار.');
  }

  const rolePool = buildRolePool(uniqueIds.length, settings);
  if (rolePool.length !== uniqueIds.length) {
    throw new Error('عدم تطابق عدد الأدوار مع عدد اللاعبين.');
  }

  const shuffledRoles = secureShuffle(rolePool);
  const assignments: Record<string, RoleId> = {};
  const summaryCounts: Partial<Record<RoleId, number>> = {};

  for (let i = 0; i < uniqueIds.length; i++) {
    const pid = uniqueIds[i];
    const role = shuffledRoles[i];
    assignments[pid] = role;
    summaryCounts[role] = (summaryCounts[role] ?? 0) + 1;
  }

  return {
    assignments,
    rolePool: shuffledRoles,
    summaryCounts,
  };
}
