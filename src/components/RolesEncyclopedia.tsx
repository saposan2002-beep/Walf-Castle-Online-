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
        <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 fantasy-inset rounded-xl">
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
              className={`px-4 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 fantasy-btn-compact ${
                filter === tab.id ? 'fantasy-cta' : 'fantasy-btn-obsidian'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="fantasy-divider" />

      {/* Faction Overview Cards (filtered by selected category) */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          filter === 'all' ? 'md:grid-cols-3' : 'max-w-2xl'
        }`}
      >
        {(
          [
            {
              id: 'villagers',
              title: 'فريق القرويين',
              description:
                'يعتمد على التحليل وجمع المعلومات وحماية الأبرياء وكشف الذئاب عبر التصويت.',
              image: '/src/assets/images/faction_villager_1797361351446.jpg',
              borderHover: 'hover:border-amber-400/50',
              titleColor: 'text-amber-400',
            },
            {
              id: 'wolves',
              title: 'فريق الذئاب',
              description:
                'يتخفى نهاراً ويضلل الاستنتاجات، ثم يتعاون سراً في الليل لاقتناص ضحاياه.',
              image: '/src/assets/images/faction_werewolf_1797361350199.jpg',
              borderHover: 'hover:border-rose-400/50',
              titleColor: 'text-rose-400',
            },
            {
              id: 'independent',
              title: 'الشخصيات المستقلة',
              description:
                'تتبع شروط فوز فردية قد تتعارض مع القرويين والذئاب معاً وتقلب موازين القلعة.',
              image: '/src/assets/images/faction_independent_1797361352812.jpg',
              borderHover: 'hover:border-indigo-400/50',
              titleColor: 'text-indigo-300',
            },
          ] as const
        )
          .filter((item) => filter === 'all' || item.id === filter)
          .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(filter === item.id ? 'all' : item.id)}
              className={`text-right rounded-2xl overflow-hidden fantasy-panel ${item.borderHover} transition-colors flex ${
                filter === 'all' ? 'flex-col' : 'flex-col sm:flex-row sm:items-center'
              }`}
            >
              <div
                className={
                  filter === 'all'
                    ? 'aspect-square max-h-52 w-full overflow-hidden bg-[#080A0F]'
                    : 'aspect-square max-h-48 sm:w-44 sm:h-44 shrink-0 overflow-hidden bg-[#080A0F]'
                }
              >
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="p-5 space-y-1.5">
                <h2 className={`text-xl font-display ${item.titleColor}`}>{item.title}</h2>
                <p className="text-xs text-slate-300 leading-relaxed">{item.description}</p>
              </div>
            </button>
          ))}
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
