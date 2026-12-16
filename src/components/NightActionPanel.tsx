import React, { useEffect, useState } from 'react';
import { Check, Crosshair, Eye, Flame, FlaskConical, Heart, Moon, Shield, Skull } from 'lucide-react';
import { ROLE_DEFINITIONS } from '../shared/roles';
import type { NightActionPayload } from '../shared/engine';
import type { RoleId, SanitizedPlayerSummary } from '../shared/types';

interface Props {
  round: number;
  viewerId: string;
  viewerRole: RoleId;
  viewerIsAlive: boolean;
  lastProtectedTargetId: string | null;
  witchHealUsed: boolean;
  witchPoisonUsed: boolean;
  wolfPreviewTargetIdForWitch: string | null;
  wolfTeammateVotes?: Record<string, string> | null;
  players: SanitizedPlayerSummary[];
  hasSubmitted: boolean;
  onSubmit: (action: NightActionPayload) => void;
}

export function NightActionPanel({
  round,
  viewerId,
  viewerRole,
  viewerIsAlive,
  lastProtectedTargetId,
  witchHealUsed,
  witchPoisonUsed,
  wolfPreviewTargetIdForWitch,
  wolfTeammateVotes,
  players,
  hasSubmitted,
  onSubmit,
}: Props) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [cupidSecondId, setCupidSecondId] = useState<string>('');
  const [witchHeal, setWitchHeal] = useState<boolean>(false);
  const [witchPoisonId, setWitchPoisonId] = useState<string>('');

  useEffect(() => {
    setSelectedId('');
    setCupidSecondId('');
    setWitchHeal(false);
    setWitchPoisonId('');
  }, [viewerId, round]);

  const alivePlayers = players.filter((p) => p.isAlive);
  const deadPlayers = players.filter((p) => !p.isAlive);

  if (!viewerIsAlive) {
    return (
      <div className="p-5 rounded-xl fantasy-panel text-center space-y-2">
        <Moon className="w-7 h-7 text-slate-500 mx-auto" />
        <h3 className="text-lg font-display text-slate-300">أنت خارج عالم الأحياء</h3>
        <p className="text-xs text-slate-400">
          تراقب أحداث القلعة بصمت حتى إعلان نتائج المباراة.
        </p>
      </div>
    );
  }

  const isWolfActor = viewerRole === 'werewolf' || viewerRole === 'white_wolf';
  const aliveWolvesCount = alivePlayers.filter(
    (p) => p.visibleRole === 'werewolf' || p.visibleRole === 'white_wolf',
  ).length;
  const wolfVotesEntries = wolfTeammateVotes ? Object.entries(wolfTeammateVotes) : [];
  const distinctWolfTargetIds = new Set(wolfVotesEntries.map(([, tid]) => tid).filter(Boolean));
  const hasWolfConflict = isWolfActor && aliveWolvesCount > 1 && distinctWolfTargetIds.size > 1;

  if (hasSubmitted) {
    const canWitchReopen =
      viewerRole === 'witch' && !witchHealUsed && Boolean(wolfPreviewTargetIdForWitch);

    return (
      <div className="p-5 rounded-xl fantasy-panel border border-emerald-500/30 text-center space-y-3">
        <Check className="w-7 h-7 text-emerald-400 mx-auto" />
        <h3 className="text-lg font-display text-[#F1EDE4]">تم تسجيل قرارك الليلي</h3>
        <p className="text-xs text-slate-400">
          يُحفظ قرارك بسرية تامة حتى تنفيذ ترتيب قدرات الليل عند الفجر.
        </p>
        {hasWolfConflict && (
          <div className="p-3 rounded-lg bg-rose-950/45 border border-rose-500/45 text-xs text-rose-200">
            تنبيه: اختيارات فريق الذئاب متضاربة حالياً! يجب اتفاق جميع الذئاب على ضحية واحدة وإلا لن يموت أحد.
          </div>
        )}
        {isWolfActor && aliveWolvesCount > 1 && (
          <button
            type="button"
            onClick={() => onSubmit({ type: 'wolf_reopen' })}
            className="px-4 py-2 fantasy-inset hover:border-amber-500 text-amber-300 font-bold rounded-lg text-xs transition-colors"
          >
            تغيير اختيار الضحية للتوافق مع الذئاب
          </button>
        )}
        {canWitchReopen && (
          <button
            type="button"
            onClick={() => onSubmit({ type: 'witch_reopen' })}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition-colors"
          >
            ظهرت ضحية الذئاب! مراجعة قرار الساحرة
          </button>
        )}
      </div>
    );
  }

  // Passive night roles (or Cupid after Night 1, Medium on Night 1)
  const isSleepingRole =
    viewerRole === 'villager' ||
    viewerRole === 'mayor' ||
    viewerRole === 'hunter' ||
    viewerRole === 'jester' ||
    viewerRole === 'tanner' ||
    (viewerRole === 'cupid' && round > 1) ||
    (viewerRole === 'medium' && (round < 2 || deadPlayers.length === 0)) ||
    (viewerRole === 'witch' && witchHealUsed && witchPoisonUsed);

  if (isSleepingRole) {
    return (
      <div className="p-5 rounded-xl fantasy-panel space-y-4">
        <div className="flex items-center gap-3">
          <Moon className="w-6 h-6 text-slate-400 shrink-0" />
          <div>
            <h3 className="text-lg font-display text-[#F1EDE4]">
              هدوء الليل — {ROLE_DEFINITIONS[viewerRole].nameAr}
            </h3>
            <p className="text-xs text-slate-400">
              ليس لديك إجراء ليلي فعّال في هذه الجولة. حافظ على هدوئك حتى شروق الشمس.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSubmit({ type: 'skip' })}
          className="w-full py-2.5 px-4 bg-[#1D2433] hover:bg-[#252E42] border border-white/15 rounded-lg text-sm font-semibold text-[#F1EDE4] transition-colors"
        >
          تأكيد النوم ومتابعة الليل
        </button>
      </div>
    );
  }

  // Little Girl quick spy action
  if (viewerRole === 'little_girl') {
    return (
      <div className="p-5 rounded-xl bg-[#141923] border border-amber-500/30 space-y-4">
        <div className="flex items-center gap-3">
          <Eye className="w-6 h-6 text-amber-400 shrink-0" />
          <div>
            <h3 className="text-lg font-display text-[#F1EDE4]">التجسس الليلي</h3>
            <p className="text-xs text-slate-300">
              تسللي إلى ممرات القلعة للحصول على خيط سري حول تحركات الذئاب الليلة.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onSubmit({ type: 'little_girl_spy' })}
            className="flex-1 py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-sm font-bold transition-colors"
          >
            تنفيذ التجسس الآن
          </button>
          <button
            type="button"
            onClick={() => onSubmit({ type: 'skip' })}
            className="py-2.5 px-4 bg-[#0B0D12] hover:bg-[#1B2230] border border-white/15 rounded-lg text-sm font-semibold text-slate-300 transition-colors"
          >
            تخطي
          </button>
        </div>
      </div>
    );
  }

  // Witch dual-potion interface
  if (viewerRole === 'witch') {
    const victim = wolfPreviewTargetIdForWitch
      ? players.find((p) => p.id === wolfPreviewTargetIdForWitch)
      : null;

    return (
      <div className="p-5 rounded-xl bg-[#141923] border border-amber-500/30 space-y-4">
        <div className="flex items-center gap-3">
          <FlaskConical className="w-6 h-6 text-amber-400 shrink-0" />
          <div>
            <h3 className="text-lg font-display text-[#F1EDE4]">مختبر الساحرة</h3>
            <p className="text-xs text-slate-300">
              {victim
                ? `رصدتِ نية الذئاب لمهاجمة (${victim.name}) هذه الليلة.`
                : 'لم تحدد الذئاب ضحيتها بعد — يمكنك الانتظار قليلاً لتظهر الضحية تلقائياً قبل التخطي.'}
            </p>
          </div>
        </div>

        {!witchHealUsed && (
          <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#0B0D12] border border-white/10 cursor-pointer">
            <span className="text-sm text-emerald-300">
              استخدام ترياق الحياة لإنقاذ ضحية الذئاب (تُستخدم مرة واحدة)
            </span>
            <input
              type="checkbox"
              checked={witchHeal}
              onChange={(e) => setWitchHeal(e.target.checked)}
              className="w-4 h-4 accent-emerald-500"
            />
          </label>
        )}

        {!witchPoisonUsed && (
          <div className="space-y-2">
            <label className="block text-xs text-rose-300">
              أو استهلاك ترياق السم على لاعب (تُستخدم مرة واحدة):
            </label>
            <select
              value={witchPoisonId}
              onChange={(e) => setWitchPoisonId(e.target.value)}
              className="w-full bg-[#0B0D12] border border-white/15 rounded-lg px-3 py-2 text-sm text-[#F1EDE4]"
            >
              <option value="">بدون استخدام السم الليلة</option>
              {alivePlayers
                .filter((p) => p.id !== viewerId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() =>
              onSubmit({
                type: 'witch_decide',
                heal: witchHeal,
                poisonTargetId: witchPoisonId || null,
              })
            }
            className="flex-1 py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-sm font-bold transition-colors"
          >
            تأكيد قرار الساحرة
          </button>
          <button
            type="button"
            onClick={() => onSubmit({ type: 'skip' })}
            className="py-2.5 px-4 bg-[#0B0D12] hover:bg-[#1B2230] border border-white/15 rounded-lg text-sm font-semibold text-slate-300 transition-colors"
          >
            تخطي
          </button>
        </div>
      </div>
    );
  }

  // Cupid Night 1 pairing
  if (viewerRole === 'cupid' && round === 1) {
    const canSubmitCupid = selectedId && cupidSecondId && selectedId !== cupidSecondId;
    return (
      <div className="p-5 rounded-xl bg-[#141923] border border-rose-500/30 space-y-4">
        <div className="flex items-center gap-3">
          <Heart className="w-6 h-6 text-rose-400 shrink-0" />
          <div>
            <h3 className="text-lg font-display text-[#F1EDE4]">سهم كيوبيد (الليلة الأولى)</h3>
            <p className="text-xs text-slate-300">
              اختر لاعبين لربط مصيرهما معاً؛ إذا سقط أحدهما يتبعه الآخر فوراً.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="bg-[#0B0D12] border border-white/15 rounded-lg px-3 py-2 text-sm text-[#F1EDE4]"
          >
            <option value="">اختر اللاعب الأول</option>
            {alivePlayers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={cupidSecondId}
            onChange={(e) => setCupidSecondId(e.target.value)}
            className="bg-[#0B0D12] border border-white/15 rounded-lg px-3 py-2 text-sm text-[#F1EDE4]"
          >
            <option value="">اختر اللاعب الثاني</option>
            {alivePlayers
              .filter((p) => p.id !== selectedId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!canSubmitCupid}
            onClick={() =>
              onSubmit({
                type: 'cupid_link',
                targetAId: selectedId,
                targetBId: cupidSecondId,
              })
            }
            className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white rounded-lg text-sm font-bold transition-colors"
          >
            ربط العاشقين
          </button>
          <button
            type="button"
            onClick={() => onSubmit({ type: 'skip' })}
            className="py-2.5 px-4 bg-[#0B0D12] hover:bg-[#1B2230] border border-white/15 rounded-lg text-sm font-semibold text-slate-300 transition-colors"
          >
            تخطي
          </button>
        </div>
      </div>
    );
  }

  // Arsonist dual choice: Douse or Ignite
  if (viewerRole === 'arsonist') {
    const candidates = alivePlayers.filter((p) => p.id !== viewerId);
    return (
      <div className="p-5 rounded-xl bg-[#141923] border border-orange-500/35 space-y-4">
        <div className="flex items-center gap-3">
          <Flame className="w-6 h-6 text-orange-400 shrink-0" />
          <div>
            <h3 className="text-lg font-display text-[#F1EDE4]">قدرة مشعل الحرائق</h3>
            <p className="text-xs text-slate-300">
              اختر هدفاً لدهنه بالوقود الليلة، أو فجّر النيران لحرق جميع الأهداف المدهونة دفعة واحدة.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {candidates.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={`p-2.5 rounded-lg border text-sm font-medium transition-colors ${
                selectedId === p.id
                  ? 'bg-orange-500/20 border-orange-400 text-orange-200'
                  : 'bg-[#0B0D12] border-white/10 text-slate-200 hover:border-white/25'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!selectedId}
            onClick={() => onSubmit({ type: 'arsonist_douse', targetId: selectedId })}
            className="flex-1 py-2.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 rounded-lg text-sm font-bold transition-colors"
          >
            دهن بالوقود
          </button>
          <button
            type="button"
            onClick={() => onSubmit({ type: 'arsonist_ignite' })}
            className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-sm font-bold transition-colors"
          >
            إشعال الحريق الآن
          </button>
          <button
            type="button"
            onClick={() => onSubmit({ type: 'skip' })}
            className="py-2.5 px-4 bg-[#0B0D12] hover:bg-[#1B2230] border border-white/15 rounded-lg text-sm font-semibold text-slate-300 transition-colors"
          >
            تخطي
          </button>
        </div>
      </div>
    );
  }

  // Standard single-target night abilities
  const getRoleTargets = (): {
    title: string;
    subtitle: string;
    buttonLabel: string;
    icon: React.ReactNode;
    candidates: SanitizedPlayerSummary[];
    buildPayload: (id: string) => NightActionPayload;
    accentClass: string;
  } => {
    switch (viewerRole) {
      case 'werewolf':
      case 'white_wolf':
        return {
          title:
            viewerRole === 'white_wolf' && round % 2 === 0
              ? 'هجوم الذئاب (ليلة زوجية: الذئب الأبيض)'
              : 'مؤامرة الذئاب الليلية',
          subtitle:
            aliveWolvesCount > 1
              ? 'يجب أن يتفق جميع الذئاب الأحياء على اختيار ضحية واحدة، وإلا لن يموت أحد هذه الليلة.'
              : 'بقي ذئب واحد فقط في القلعة؛ اختر ضحيتك لهذه الليلة.',
          buttonLabel: 'تأكيد هدف الهجوم',
          icon: <Skull className="w-6 h-6 text-rose-400 shrink-0" />,
          candidates: alivePlayers.filter(
            (p) => p.visibleRole !== 'werewolf' && p.visibleRole !== 'white_wolf',
          ),
          buildPayload: (id) => ({ type: 'wolf_attack', targetId: id }),
          accentClass: 'bg-rose-600 hover:bg-rose-500 text-white',
        };
      case 'seer':
        return {
          title: 'بصيرة العرّاف',
          subtitle: 'اختر لاعباً حيّاً لكشف دوره السري وانتمائه.',
          buttonLabel: 'كشف الهوية',
          icon: <Eye className="w-6 h-6 text-amber-400 shrink-0" />,
          candidates: alivePlayers.filter((p) => p.id !== viewerId),
          buildPayload: (id) => ({ type: 'seer_inspect', targetId: id }),
          accentClass: 'bg-amber-500 hover:bg-amber-400 text-slate-950',
        };
      case 'doctor':
        return {
          title: 'حماية الطبيب',
          subtitle: 'اختر لاعباً لحمايته من الهجوم (يُمنع تكرار الهدف نفسه ليلتين متتاليتين).',
          buttonLabel: 'توفير الحماية',
          icon: <Shield className="w-6 h-6 text-emerald-400 shrink-0" />,
          candidates: alivePlayers.filter((p) => p.id !== lastProtectedTargetId),
          buildPayload: (id) => ({ type: 'doctor_protect', targetId: id }),
          accentClass: 'bg-emerald-600 hover:bg-emerald-500 text-white',
        };
      case 'bodyguard':
        return {
          title: 'حراسة الحارس الشخصي',
          subtitle: 'اختر لاعباً لتفديه بنفسك إذا هوجم (باستثناء نفسك والهدف السابق).',
          buttonLabel: 'تعيين الحراسة',
          icon: <Shield className="w-6 h-6 text-sky-400 shrink-0" />,
          candidates: alivePlayers.filter(
            (p) => p.id !== viewerId && p.id !== lastProtectedTargetId,
          ),
          buildPayload: (id) => ({ type: 'bodyguard_guard', targetId: id }),
          accentClass: 'bg-sky-600 hover:bg-sky-500 text-white',
        };
      case 'guardian_angel':
        return {
          title: 'بركة الملاك الحارس',
          subtitle: 'اختر لاعباً لمنحه درعاً يصد الهجمات والسموم الليلة.',
          buttonLabel: 'منح البركة',
          icon: <Shield className="w-6 h-6 text-amber-300 shrink-0" />,
          candidates: alivePlayers.filter((p) => p.id !== lastProtectedTargetId),
          buildPayload: (id) => ({ type: 'guardian_protect', targetId: id }),
          accentClass: 'bg-amber-500 hover:bg-amber-400 text-slate-950',
        };
      case 'medium':
        return {
          title: 'استحضار الوسيط',
          subtitle: 'تواصل مع أحد المغادرين لمعرفة الفريق الذي كان ينتمي إليه.',
          buttonLabel: 'مخاطبة الروح',
          icon: <Moon className="w-6 h-6 text-indigo-300 shrink-0" />,
          candidates: deadPlayers,
          buildPayload: (id) => ({ type: 'medium_commune', targetId: id }),
          accentClass: 'bg-indigo-600 hover:bg-indigo-500 text-white',
        };
      case 'serial_killer':
      default:
        return {
          title: 'مطاردة القاتل المتسلسل',
          subtitle: 'اختر ضحيتك المستقلة لهذه الليلة.',
          buttonLabel: 'تأكيد الضحية',
          icon: <Skull className="w-6 h-6 text-rose-400 shrink-0" />,
          candidates: alivePlayers.filter((p) => p.id !== viewerId),
          buildPayload: (id) => ({ type: 'serial_killer_attack', targetId: id }),
          accentClass: 'bg-rose-600 hover:bg-rose-500 text-white',
        };
    }
  };

  const cfg = getRoleTargets();

  // Compute fellow wolf selections mapped by targetId -> array of fellow wolf names
  const fellowWolfSelections = new Map<string, string[]>();
  if (isWolfActor && wolfTeammateVotes) {
    for (const [wolfId, targetId] of Object.entries(wolfTeammateVotes)) {
      if (wolfId === viewerId || !targetId) continue;
      const wolfName = players.find((p) => p.id === wolfId)?.name ?? 'رفيقك الذئب';
      const arr = fellowWolfSelections.get(targetId) ?? [];
      arr.push(wolfName);
      fellowWolfSelections.set(targetId, arr);
    }
  }

  return (
    <div className="p-5 rounded-xl fantasy-panel space-y-4">
      <div className="flex items-center gap-3">
        {cfg.icon}
        <div>
          <h3 className="text-lg font-display text-[#F1EDE4]">{cfg.title}</h3>
          <p className="text-xs text-slate-400">{cfg.subtitle}</p>
        </div>
      </div>

      {isWolfActor && fellowWolfSelections.size > 0 && (
        <div className="p-3 rounded-lg bg-rose-950/35 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            {Array.from(fellowWolfSelections.entries())
              .map(([tid, wolves]) => {
                const targetName = players.find((p) => p.id === tid)?.name ?? '';
                return `اختار رفيقك (${wolves.join('، ')}) استهداف (${targetName})`;
              })
              .join(' · ')}
            {hasWolfConflict ? ' — تنبيه: تضارب الاختيارات يمنع القتل الليلة!' : ''}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {cfg.candidates.map((p) => {
          const markedByWolves = fellowWolfSelections.get(p.id);
          const isMarkedByTeammate = Boolean(markedByWolves && markedByWolves.length > 0);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={`p-2.5 rounded-lg border text-sm font-medium transition-colors text-right flex flex-col gap-1 ${
                selectedId === p.id
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : isMarkedByTeammate
                    ? 'bg-rose-950/40 border-rose-500/70 text-rose-100 hover:border-rose-400'
                    : 'bg-[#0B0D12] border-white/10 text-slate-200 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 w-full">
                <span className="truncate">{p.name}</span>
                {isMarkedByTeammate && (
                  <Crosshair
                    className="w-4 h-4 text-rose-400 shrink-0"
                    aria-label="ضحية مختارة من رفيقك الذئب"
                  />
                )}
              </div>
              {isMarkedByTeammate && (
                <span className="text-[10px] text-rose-300 truncate">
                  هدف {markedByWolves!.join('، ')}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!selectedId}
          onClick={() => onSubmit(cfg.buildPayload(selectedId))}
          className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-bold transition-colors disabled:opacity-40 ${cfg.accentClass}`}
        >
          {cfg.buttonLabel}
        </button>

        {viewerRole === 'white_wolf' && round % 2 === 0 && (
          <button
            type="button"
            disabled={!selectedId}
            onClick={() => onSubmit({ type: 'white_wolf_kill', targetId: selectedId })}
            className="py-2.5 px-4 bg-[#0B0D12] border border-rose-500/40 text-rose-300 hover:bg-rose-950/40 disabled:opacity-40 rounded-lg text-xs font-semibold transition-colors"
          >
            استهداف خياني بالذئب الأبيض
          </button>
        )}

        <button
          type="button"
          onClick={() => onSubmit({ type: 'skip' })}
          className="py-2.5 px-4 bg-[#0B0D12] hover:bg-[#1B2230] border border-white/15 rounded-lg text-sm font-semibold text-slate-300 transition-colors"
        >
          تخطي
        </button>
      </div>
    </div>
  );
}
