import React from 'react';
import { Award, RotateCcw } from 'lucide-react';
import { FACTION_LABELS_AR, ROLE_DEFINITIONS } from '../shared/roles';
import type {
  DeathCause,
  MatchResultSummary,
  PublicEventLog,
  RoleId,
  SecretClue,
} from '../shared/types';
import { PlayerCrestBadge, RoleSigil } from './RoleSigil';

export interface ResultsRosterPlayer {
  id: string;
  name: string;
  avatarId: string;
  isAlive: boolean;
  role: RoleId | null;
  deathRound: number | null;
  deathCause: DeathCause | null;
}

const DEATH_CAUSE_AR: Record<DeathCause, string> = {
  wolf_attack: 'هجوم الذئاب',
  white_wolf_betrayal: 'خيانة الذئب الأبيض',
  serial_killer: 'القاتل المتسلسل',
  witch_poison: 'سم الساحرة',
  arsonist_fire: 'حريق مشعل الحرائق',
  bodyguard_sacrifice: 'فداء الحارس الشخصي',
  hunter_shot: 'رصاصة الصياد',
  village_vote: 'تصويت القرية',
  heartbreak: 'ميثاق العاشقين',
};

export function ResultsBoard({
  result,
  players,
  publicEvents,
  personalClues,
  canReset,
  onPlayAgain,
  onExitHome,
}: {
  result: MatchResultSummary;
  players: ResultsRosterPlayer[];
  publicEvents: PublicEventLog[];
  personalClues?: SecretClue[];
  canReset: boolean;
  onPlayAgain: () => void;
  onExitHome: () => void;
}) {
  return (
    <div className="space-y-8">
      {/* Victory Summary Header */}
      <div className="p-6 sm:p-8 rounded-2xl fantasy-panel border-amber-500/40 text-center space-y-3">
        <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center mx-auto">
          <Award className="w-6 h-6" />
        </div>
        <div className="text-xs text-amber-400 font-semibold">
          {FACTION_LABELS_AR[result.winnerFaction]}
        </div>
        <h2 className="text-3xl sm:text-4xl font-display fantasy-gold-text">
          {result.winnerTitleAr}
        </h2>
        <p className="text-sm text-slate-300 max-w-2xl mx-auto leading-relaxed">
          {result.winReasonAr}
        </p>

        <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
          {canReset && (
            <button
              type="button"
              onClick={onPlayAgain}
              className="inline-flex items-center gap-2 px-5 py-2.5 fantasy-cta font-bold rounded-lg text-sm transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>لعب جولة جديدة</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExitHome}
            className="px-5 py-2.5 fantasy-inset hover:bg-[#1B2230] text-slate-200 font-semibold rounded-lg text-sm transition-colors"
          >
            العودة للرئيسية
          </button>
        </div>
      </div>

      {/* Full Role Reveal Roster */}
      <section className="space-y-4">
        <h3 className="text-xl font-display text-[#F1EDE4]">
          كشف الهويات الحقيقية لجميع المشاركين
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {players.map((p) => {
            const def = p.role ? ROLE_DEFINITIONS[p.role] : null;
            const isWinner = result.winnerPlayerIds.includes(p.id);
            return (
              <div
                key={p.id}
                className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                  isWinner
                    ? 'fantasy-panel border-amber-500/45'
                    : 'fantasy-panel'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerCrestBadge avatarId={p.avatarId} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#F1EDE4] truncate">
                        {p.name}
                      </span>
                      {isWinner && (
                        <span className="text-[11px] text-amber-400 font-semibold shrink-0">
                          فائز
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300">
                      {def ? `${def.nameAr} · ${FACTION_LABELS_AR[def.faction]}` : 'غير محدد'}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {p.isAlive
                        ? 'نجا حتى النهاية'
                        : `أُقصي في الجولة ${p.deathRound ?? 1}${
                            p.deathCause ? ` · ${DEATH_CAUSE_AR[p.deathCause]}` : ''
                          }`}
                    </div>
                  </div>
                </div>

                <div className="w-9 h-9 rounded-lg fantasy-inset flex items-center justify-center shrink-0 text-amber-400">
                  <RoleSigil roleId={p.role} className="w-5 h-5" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Clues & Chronicle */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl fantasy-panel space-y-3">
          <h4 className="text-lg font-display text-[#F1EDE4]">سجل أحداث المباراة</h4>
          <div className="space-y-2 max-h-72 overflow-y-auto pl-2">
            {publicEvents.map((evt) => (
              <div
                key={evt.id}
                className="text-xs text-slate-300 py-2 border-b border-amber-500/10 last:border-0 leading-relaxed"
              >
                <span className="text-amber-400 font-mono-num ml-2">
                  [الجولة {evt.round}]
                </span>
                <span>{evt.textAr}</span>
              </div>
            ))}
          </div>
        </div>

        {personalClues && personalClues.length > 0 && (
          <div className="p-5 rounded-2xl fantasy-panel space-y-3">
            <h4 className="text-lg font-display text-[#F1EDE4]">المعلومات السرية المكتشفة</h4>
            <div className="space-y-2 max-h-72 overflow-y-auto pl-2">
              {personalClues.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-lg fantasy-inset space-y-1"
                >
                  <div className="text-xs font-semibold text-amber-400">{c.titleAr}</div>
                  <div className="text-xs text-slate-300">{c.detailAr}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
