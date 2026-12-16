import React, { useEffect, useState } from 'react';
import { ALL_ROLE_IDS, FACTION_LABELS_AR, ROLE_DEFINITIONS } from '../shared/roles';
import type { Faction } from '../shared/types';
import { RoleSigil } from './RoleSigil';

export function RolesEncyclopedia({
  initialFaction = 'all',
}: {
  initialFaction?: 'all' | Faction;
}) {
  const [filter, setFilter] = useState<'all' | Faction>(initialFaction);

  useEffect(() => {
    setFilter(initialFaction);
  }, [initialFaction]);

  const filteredRoles = ALL_ROLE_IDS.filter(
    (id) => filter === 'all' || ROLE_DEFINITIONS[id].faction === filter,
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-display fantasy-gold-text">
            موسوعة شخصيات القلعة
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            17 شخصية بقدرات سرية وتفاعلات مترابطة بين فريق القرويين، قطيع الذئاب، والشخصيات المستقلة.
          </p>
        </div>

        {/* Interactive Faction Filter */}
        <div className="inline-flex items-center gap-1 p-1 fantasy-inset rounded-lg">
          {(
            [
              { id: 'all', label: 'الجميع' },
              { id: 'villagers', label: 'القرويون' },
              { id: 'wolves', label: 'الذئاب' },
              { id: 'independent', label: 'المستقلون' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'fantasy-cta font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="fantasy-divider" />

      {/* Three Factions Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <button
          type="button"
          onClick={() => setFilter('villagers')}
          className="text-right rounded-2xl overflow-hidden fantasy-panel hover:border-amber-400/50 transition-colors flex flex-col"
        >
          <div className="aspect-square max-h-52 w-full overflow-hidden bg-[#080A0F]">
            <img
              src="/src/assets/images/faction_villager_1797361351446.jpg"
              alt="فريق القرويين"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-5 space-y-1.5">
            <h2 className="text-xl font-display text-amber-400">فريق القرويين</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              يعتمد على التحليل وجمع المعلومات وحماية الأبرياء وكشف الذئاب عبر التصويت.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter('wolves')}
          className="text-right rounded-2xl overflow-hidden fantasy-panel hover:border-rose-400/50 transition-colors flex flex-col"
        >
          <div className="aspect-square max-h-52 w-full overflow-hidden bg-[#080A0F]">
            <img
              src="/src/assets/images/faction_werewolf_1797361350199.jpg"
              alt="فريق الذئاب"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-5 space-y-1.5">
            <h2 className="text-xl font-display text-rose-400">فريق الذئاب</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              يتخفى نهاراً ويضلل الاستنتاجات، ثم يتعاون سراً في الليل لاقتناص ضحاياه.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter('independent')}
          className="text-right rounded-2xl overflow-hidden fantasy-panel hover:border-indigo-400/50 transition-colors flex flex-col"
        >
          <div className="aspect-square max-h-52 w-full overflow-hidden bg-[#080A0F]">
            <img
              src="/src/assets/images/faction_independent_1797361352812.jpg"
              alt="الشخصيات المستقلة"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-5 space-y-1.5">
            <h2 className="text-xl font-display text-indigo-300">الشخصيات المستقلة</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              تتبع شروط فوز فردية قد تتعارض مع القرويين والذئاب معاً وتقلب موازين القلعة.
            </p>
          </div>
        </button>
      </div>

      {/* Roles Directory Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredRoles.map((roleId) => {
          const def = ROLE_DEFINITIONS[roleId];
          return (
            <div
              key={roleId}
              className="p-5 rounded-2xl fantasy-panel space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">
                    {FACTION_LABELS_AR[def.faction]} · {def.hasNightAction ? 'قدرة ليلية' : 'قدرة نهارية / تفاعلية'}
                  </div>
                  <h3 className="text-xl font-display text-[#F1EDE4] mt-0.5">{def.nameAr}</h3>
                </div>
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
                    def.faction === 'wolves'
                      ? 'bg-rose-950/60 border-rose-500/30 text-rose-400'
                      : def.faction === 'independent'
                        ? 'bg-indigo-950/60 border-indigo-400/30 text-indigo-300'
                        : 'bg-amber-950/50 border-amber-500/30 text-amber-400'
                  }`}
                >
                  <RoleSigil roleId={roleId} className="w-5 h-5" />
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{def.abilityAr}</p>
              <div className="pt-2 border-t border-amber-500/15 text-[11px] text-amber-400/90">
                شرط الفوز: {def.winConditionAr}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
