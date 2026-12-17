import React, { useMemo } from 'react';
import {
  ALL_ROLE_IDS,
  FACTION_LABELS_AR,
  ROLE_DEFINITIONS,
  buildRolePool,
} from '../shared/roles';
import type { RoleId, RoomSettings } from '../shared/types';
import { RoleSigil } from './RoleSigil';

interface Props {
  settings: RoomSettings;
  playerCount: number;
  readOnly?: boolean;
  onChange: (next: RoomSettings) => void;
}

export function RoomSettingsPanel({
  settings,
  playerCount,
  readOnly = false,
  onChange,
}: Props) {
  const effectiveCount = Math.max(4, playerCount);

  const previewCounts = useMemo(() => {
    try {
      const pool = buildRolePool(effectiveCount, settings);
      const map: Partial<Record<RoleId, number>> = {};
      for (const r of pool) {
        map[r] = (map[r] ?? 0) + 1;
      }
      return { map, total: pool.length, error: null as string | null };
    } catch (err) {
      return {
        map: {},
        total: 0,
        error: err instanceof Error ? err.message : 'تعذر حساب التوزيع.',
      };
    }
  }, [effectiveCount, settings]);

  const toggleRoleEnabled = (roleId: RoleId) => {
    if (readOnly) return;
    if (roleId === 'werewolf' || roleId === 'villager') return; // Core baseline roles
    const exists = settings.enabledRoles.includes(roleId);
    const nextEnabled = exists
      ? settings.enabledRoles.filter((id) => id !== roleId)
      : [...settings.enabledRoles, roleId];
    onChange({ ...settings, enabledRoles: nextEnabled });
  };

  const setCustomRoleCount = (roleId: RoleId, delta: number) => {
    if (readOnly) return;
    const current = settings.roleCounts[roleId] ?? 0;
    const max = ROLE_DEFINITIONS[roleId].maxPerMatch;
    const nextVal = Math.max(0, Math.min(max, current + delta));
    const nextEnabled =
      nextVal > 0 && !settings.enabledRoles.includes(roleId)
        ? [...settings.enabledRoles, roleId]
        : settings.enabledRoles;
    onChange({
      ...settings,
      enabledRoles: nextEnabled,
      roleCounts: { ...settings.roleCounts, [roleId]: nextVal },
    });
  };

  return (
    <div className="space-y-6">
      {/* Distribution Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h3 className="text-lg font-display text-[#F1EDE4]">نظام توزيع الأدوار</h3>
          <p className="text-xs text-slate-400">
            يُوزع النظام الأدوار سرياً دون تداخل بناءً على عدد اللاعبين ({effectiveCount})
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 p-1.5 fantasy-inset rounded-xl">
          <button
            type="button"
            disabled={readOnly}
            onClick={() => onChange({ ...settings, distributionMode: 'auto' })}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 fantasy-btn-compact ${
              settings.distributionMode === 'auto'
                ? 'fantasy-cta'
                : 'fantasy-btn-obsidian opacity-80 hover:opacity-100'
            } ${readOnly ? 'opacity-65 cursor-not-allowed' : ''}`}
          >
            تلقائي متوازن
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => onChange({ ...settings, distributionMode: 'custom' })}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 fantasy-btn-compact ${
              settings.distributionMode === 'custom'
                ? 'fantasy-cta'
                : 'fantasy-btn-obsidian opacity-80 hover:opacity-100'
            } ${readOnly ? 'opacity-65 cursor-not-allowed' : ''}`}
          >
            تخصيص يدوي
          </button>
        </div>
      </div>

      {/* Auto options vs Custom options */}
      {settings.distributionMode === 'auto' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex items-center justify-between gap-3 p-3.5 fantasy-inset rounded-lg cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-[#F1EDE4]">
                تفعيل الشخصيات المستقلة
              </span>
              <span className="block text-xs text-slate-400">
                المهرج، القاتل المتسلسل، مشعل الحرائق، الدباغ (5+ لاعبين)
              </span>
            </div>
            <input
              type="checkbox"
              disabled={readOnly}
              checked={settings.allowIndependent}
              onChange={(e) => onChange({ ...settings, allowIndependent: e.target.checked })}
              className="w-4 h-4 accent-amber-500"
            />
          </label>

          <div className="flex items-center justify-between gap-3 p-3.5 fantasy-inset rounded-lg">
            <div>
              <span className="block text-sm font-semibold text-[#F1EDE4]">
                عدد الذئاب
              </span>
              <span className="block text-xs text-slate-400">
                تلقائي أو حدد عدداً ثابتاً
              </span>
            </div>
            <select
              disabled={readOnly}
              value={settings.wolfCountOverride ?? 'auto'}
              onChange={(e) =>
                onChange({
                  ...settings,
                  wolfCountOverride: e.target.value === 'auto' ? null : Number(e.target.value),
                })
              }
              className="bg-[#141923] border border-white/15 rounded-md px-3 py-1.5 text-xs text-[#F1EDE4] focus:outline-none focus:border-amber-500"
            >
              <option value="auto">تلقائي ({effectiveCount <= 5 ? 1 : effectiveCount <= 9 ? 2 : 3})</option>
              <option value="1">1 ذئب</option>
              <option value="2">2 ذئبان</option>
              <option value="3">3 ذئاب</option>
              <option value="4">4 ذئاب</option>
            </select>
          </div>
        </div>
      )}

      {/* Tie rule & Durations */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 fantasy-inset rounded-lg">
          <label className="block text-xs text-slate-400 mb-1.5">حسم التعادل بالتصويت</label>
          <select
            disabled={readOnly}
            value={settings.tieRule}
            onChange={(e) =>
              onChange({ ...settings, tieRule: e.target.value as 'no_lynch' | 'mayor_decides' })
            }
            className="w-full bg-[#141923] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F1EDE4]"
          >
            <option value="no_lynch">لا إقصاء عند التعادل</option>
            <option value="mayor_decides">تصويت العمدة يحسم التعادل</option>
          </select>
        </div>

        <div className="p-3 fantasy-inset rounded-lg">
          <label className="block text-xs text-slate-400 mb-1.5">مدة الليل (بالثواني)</label>
          <select
            disabled={readOnly}
            value={settings.nightDurationSec}
            onChange={(e) =>
              onChange({ ...settings, nightDurationSec: Number(e.target.value) })
            }
            className="w-full bg-[#141923] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F1EDE4] font-mono-num"
          >
            <option value={30}>30 ثانية</option>
            <option value={45}>45 ثانية</option>
            <option value={60}>60 ثانية</option>
            <option value={90}>90 ثانية</option>
          </select>
        </div>

        <div className="p-3 fantasy-inset rounded-lg">
          <label className="block text-xs text-slate-400 mb-1.5">مدة النقاش النهاري</label>
          <select
            disabled={readOnly}
            value={settings.dayDurationSec}
            onChange={(e) =>
              onChange({ ...settings, dayDurationSec: Number(e.target.value) })
            }
            className="w-full bg-[#141923] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F1EDE4] font-mono-num"
          >
            <option value={60}>60 ثانية</option>
            <option value={90}>90 ثانية</option>
            <option value={120}>120 ثانية</option>
            <option value={180}>180 ثانية</option>
          </select>
        </div>
      </div>

      <label className="flex items-center justify-between gap-3 p-3.5 fantasy-inset rounded-lg cursor-pointer">
        <div>
          <span className="block text-sm font-semibold text-[#F1EDE4]">
            قناة صوتية سرية للذئاب ليلاً (أونلاين)
          </span>
          <span className="block text-xs text-slate-400">
            يسمح للذئاب الأحياء بالهمس صوتياً أثناء الليل دون أن يسمعهم القرويون أو المُقصَون.
          </span>
        </div>
        <input
          type="checkbox"
          disabled={readOnly}
          checked={settings.allowWolfNightVoice ?? true}
          onChange={(e) => onChange({ ...settings, allowWolfNightVoice: e.target.checked })}
          className="w-4 h-4 accent-amber-500"
        />
      </label>

      {/* Role Selector Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-semibold text-[#F1EDE4]">
            الشخصيات المفعّلة في الغرفة
          </h4>
          <span className="text-xs text-slate-400 font-mono-num">
            {settings.enabledRoles.length} / {ALL_ROLE_IDS.length} شخصية
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {ALL_ROLE_IDS.map((roleId) => {
            const def = ROLE_DEFINITIONS[roleId];
            const isEnabled = settings.enabledRoles.includes(roleId);
            const isLocked = roleId === 'werewolf' || roleId === 'villager';
            const customQty = settings.roleCounts[roleId] ?? 0;

            return (
              <div
                key={roleId}
                className={`p-3 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                  isEnabled
                    ? 'bg-[#141923] border-amber-500/35'
                    : 'bg-[#0B0D12] border-white/10 opacity-65'
                }`}
              >
                <button
                  type="button"
                  disabled={readOnly || isLocked}
                  onClick={() => toggleRoleEnabled(roleId)}
                  className="flex items-center gap-2.5 text-right flex-1 min-w-0"
                >
                  <span
                    className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${
                      def.faction === 'wolves'
                        ? 'bg-rose-950/60 text-rose-400'
                        : def.faction === 'independent'
                          ? 'bg-indigo-950/60 text-indigo-300'
                          : 'bg-amber-950/50 text-amber-400'
                    }`}
                  >
                    <RoleSigil roleId={roleId} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F1EDE4] truncate">
                      {def.nameAr}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {FACTION_LABELS_AR[def.faction]}
                    </div>
                  </div>
                </button>

                {settings.distributionMode === 'custom' ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={readOnly || customQty <= 0}
                      onClick={() => setCustomRoleCount(roleId, -1)}
                      className="w-7 h-7 rounded-lg fantasy-btn-obsidian fantasy-btn-compact text-xs font-bold disabled:opacity-35 flex items-center justify-center"
                    >
                      -
                    </button>
                    <span className="w-5 text-center text-xs font-mono-num text-[#F1EDE4]">
                      {customQty}
                    </span>
                    <button
                      type="button"
                      disabled={readOnly || customQty >= def.maxPerMatch}
                      onClick={() => setCustomRoleCount(roleId, 1)}
                      className="w-7 h-7 rounded-lg fantasy-btn-obsidian fantasy-btn-compact text-xs font-bold disabled:opacity-35 flex items-center justify-center"
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400 shrink-0">
                    {isLocked ? 'أساسي' : isEnabled ? 'مفعّل' : 'معطّل'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Preview of Assigned Role Distribution */}
      <div className="p-4 rounded-lg fantasy-inset">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-amber-400">
            معاينة التوزيع المتوقع ({previewCounts.total} مقعد)
          </span>
          <span className="text-xs text-slate-400">
            يُخلط التوزيع عشوائياً وبسرية تامة عند بدء المباراة
          </span>
        </div>
        {previewCounts.error ? (
          <p className="text-xs text-rose-400">{previewCounts.error}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
            {(Object.entries(previewCounts.map) as [RoleId, number][]).map(([rId, count]) => (
              <span key={rId} className="inline-flex items-center gap-1.5">
                <span className="text-slate-200">{ROLE_DEFINITIONS[rId].nameAr}</span>
                <span className="font-mono-num text-amber-400">×{count}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
