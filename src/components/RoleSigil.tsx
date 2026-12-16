import React from 'react';
import type { RoleId } from '../shared/types';

export const AVATAR_CRESTS = [
  { id: 'crest_wolf', labelAr: 'شعار الذئب' },
  { id: 'crest_tower', labelAr: 'برج القلعة' },
  { id: 'crest_moon', labelAr: 'الهلال الفضي' },
  { id: 'crest_lantern', labelAr: 'مصباح الحارس' },
  { id: 'crest_crown', labelAr: 'تاج العمدة' },
  { id: 'crest_dagger', labelAr: 'نصل الظل' },
] as const;

export function RoleSigil({
  roleId,
  className = 'w-6 h-6',
}: {
  roleId: RoleId | null;
  className?: string;
}) {
  const commonProps = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (roleId) {
    // الذئب: رأس ذئب حاد بملامح شرسة وأنياب
    case 'werewolf':
      return (
        <svg {...commonProps}>
          <path d="M5 3l3.5 4.5h7L19 3l-1 8.5 2 3.5-3 3-5 3-5-3-3-3.5 2-3.5L5 3z" />
          <path d="M8.5 11.5l1.5 1" />
          <path d="M15.5 11.5l-1.5 1" />
          <path d="M10.5 16.5L12 18l1.5-1.5" />
        </svg>
      );

    // الذئب الأبيض: رأس ذئب يتوسط جبينه رمز ألفا وهلال مزدوج
    case 'white_wolf':
      return (
        <svg {...commonProps}>
          <path d="M4.5 3.5l3.5 4h8l3.5-4-.8 8 1.8 3.2-3.2 3.3L12 21l-5.3-3-3.2-3.3 1.8-3.2-.8-8z" />
          <path d="M12 6.5l1.3 2.3-1.3 1.4-1.3-1.4L12 6.5z" />
          <path d="M8.5 12.5l1.5.8" />
          <path d="M15.5 12.5l-1.5.8" />
          <path d="M10 16.5l2 1.8 2-1.8" />
        </svg>
      );

    // القروي: منزل قروي ومذراة / فأس العمل القروي
    case 'villager':
      return (
        <svg {...commonProps}>
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5.5 9v11h13V9" />
          <path d="M10 20v-5.5h4V20" />
          <path d="M10.5 10.5h3" />
        </svg>
      );

    // العرّاف: عين البصيرة داخل هلال وكرة تنجيم
    case 'seer':
      return (
        <svg {...commonProps}>
          <path d="M2.5 12s3.8-6 9.5-6 9.5 6 9.5 6-3.8 6-9.5 6-9.5-6-9.5-6z" />
          <circle cx="12" cy="12" r="2.75" />
          <path d="M12 3v1.5" />
          <path d="M6.5 4.5l1 1.2" />
          <path d="M17.5 4.5l-1 1.2" />
        </svg>
      );

    // الطبيب: سماعات طبية
    case 'doctor':
      return (
        <svg {...commonProps}>
          <path d="M4.5 3.5h1.8" />
          <path d="M11.7 3.5h1.8" />
          <path d="M4.5 3.5v4.5a4.5 4.5 0 009 0V3.5" />
          <path d="M9 12.5v3a4.75 4.75 0 009.5 0v-4" />
          <circle cx="18.5" cy="9.5" r="2" />
          <circle cx="18.5" cy="9.5" r="0.5" fill="currentColor" />
        </svg>
      );

    // الساحرة: قارورة ترياق وسحر بنجمة خفية
    case 'witch':
      return (
        <svg {...commonProps}>
          <path d="M9.5 3h5" />
          <path d="M10.5 3v4.2L5.8 15a3.5 3.5 0 003 5.2h6.4a3.5 3.5 0 003-5.2l-4.7-7.8V3" />
          <path d="M7.5 15.5c1.5-.8 3 .8 4.5 0s3-.8 4.5 0" />
          <circle cx="11" cy="12" r="0.6" fill="currentColor" />
        </svg>
      );

    // الحارس الشخصي: درع فولاذي يتقاطع خلفه نصل حراسة
    case 'bodyguard':
      return (
        <svg {...commonProps}>
          <path d="M12 2.5L4.5 5.5v6c0 4.8 3.2 8.6 7.5 10 4.3-1.4 7.5-5.2 7.5-10v-6L12 2.5z" />
          <path d="M12 6.5v10" />
          <path d="M8.5 10h7" />
        </svg>
      );

    // العمدة: تاج حكم ثلاثي الرؤوس مع قاعدة مرصعة
    case 'mayor':
      return (
        <svg {...commonProps}>
          <path d="M3.5 17.5L2.5 7l5 4 4.5-6 4.5 6 5-4-1 10.5h-17z" />
          <path d="M4.5 20.5h15" />
          <circle cx="12" cy="13.5" r="1" fill="currentColor" />
        </svg>
      );

    // الصياد: بندقية / سهم تصويب وعلامة قنص دقيقة
    case 'hunter':
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M12 2.5v3.5" />
          <path d="M12 18v3.5" />
          <path d="M2.5 12H6" />
          <path d="M18 12h3.5" />
        </svg>
      );

    // كيوبيد: قلب يخترقه سهم الحب
    case 'cupid':
      return (
        <svg {...commonProps}>
          <path d="M12 20s-6.5-4.2-8.2-8.3A4.6 4.6 0 0112 7.3a4.6 4.6 0 018.2 4.4C18.5 15.8 12 20 12 20z" />
          <path d="M3 20l5.5-5.5" />
          <path d="M15.5 7.5L21 2" />
          <path d="M17.5 2H21v3.5" />
        </svg>
      );

    // الملاك الحارس: أجنحة حامية وهالة نور سماوية
    case 'guardian_angel':
      return (
        <svg {...commonProps}>
          <ellipse cx="12" cy="5.5" rx="4.5" ry="1.8" />
          <path d="M12 10.5c-2.5-1.5-6-2-9-1 1 3.5 3 6.2 6.5 7.5" />
          <path d="M12 10.5c2.5-1.5 6-2 9-1-1 3.5-3 6.2-6.5 7.5" />
          <path d="M12 10.5V21" />
        </svg>
      );

    // الوسيط: شمعة أرواح يتصاعد منها طيف روحي
    case 'medium':
      return (
        <svg {...commonProps}>
          <path d="M9 13h6v7.5H9z" />
          <path d="M7.5 20.5h9" />
          <path d="M12 13v-2" />
          <path d="M12 10c-2-1.2-2.2-3.7 0-5.8 2.2 2.1 2 4.6 0 5.8z" />
          <path d="M6 7.5c.4-1.5 1.5-2.6 3-3" />
          <path d="M18 7.5c-.4-1.5-1.5-2.6-3-3" />
        </svg>
      );

    // الفتاة الصغيرة: ثقب مفتاح / باب موارب تتلصص منه عين
    case 'little_girl':
      return (
        <svg {...commonProps}>
          <path d="M6 3h12v18H6z" />
          <path d="M14.5 3v18" />
          <circle cx="10.2" cy="12" r="2.1" />
          <circle cx="10.2" cy="12" r="0.6" fill="currentColor" />
        </svg>
      );

    // مشعل الحرائق: شعلة لهب قوية فوق جرة وقود
    case 'arsonist':
      return (
        <svg {...commonProps}>
          <path d="M12 2.5c2.2 2.8 4.8 5.2 4.8 8.3a4.8 4.8 0 01-9.6 0c0-1.6.7-3.1 1.7-4.4.3 1.4 1.2 2.2 2.1 2.4-.6-2.3 0-4.4 1-6.3z" />
          <path d="M7 18.5h10v2.5H7z" />
          <path d="M9 15.5l1 3" />
          <path d="M15 15.5l-1 3" />
        </svg>
      );

    // القاتل المتسلسل: خنجر حاد وقطرة دم
    case 'serial_killer':
      return (
        <svg {...commonProps}>
          <path d="M19 3l-8.5 8.5 2 2L21 5l-2-2z" />
          <path d="M8.5 10.5l5 5" />
          <path d="M10.5 13.5L5.5 18.5l-2-2 5-5" />
          <path d="M18 15.5c1.1 1.3 1.8 2.2 1.8 3.2a1.8 1.8 0 01-3.6 0c0-1 .7-1.9 1.8-3.2z" />
        </svg>
      );

    // المهرج: قبعة مهرج بثلاثة أجراس متدلية
    case 'jester':
      return (
        <svg {...commonProps}>
          <path d="M4.5 16.5c0-4 2.5-7.5 4.5-9.5 1 2.2 2 3.2 3 3.2s2-1 3-3.2c2 2 4.5 5.5 4.5 9.5H4.5z" />
          <circle cx="4" cy="11.5" r="1.4" />
          <circle cx="12" cy="4.5" r="1.4" />
          <circle cx="20" cy="11.5" r="1.4" />
          <path d="M4.5 16.5c0-2 1.5-3.8 3-4.5" />
          <path d="M19.5 16.5c0-2-1.5-3.8-3-4.5" />
          <path d="M4 19.5h16" />
        </svg>
      );

    // الدباغ: سكين دباغة مقوسة وجلد مشدود
    case 'tanner':
      return (
        <svg {...commonProps}>
          <path d="M5 5.5c2 1.5 4.5 1.5 7 0s5-1.5 7 0c-1 3.5-1 7.5 0 11-2 1.5-4.5 1.5-7 0s-5-1.5-7 0c1-3.5 1-7.5 0-11z" />
          <path d="M9.5 10.5l5 5" />
          <path d="M14.5 10.5l-5 5" />
        </svg>
      );

    default:
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20a7 7 0 0114 0" />
        </svg>
      );
  }
}

export function PlayerCrestBadge({
  avatarId,
  size = 'md',
}: {
  avatarId: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-14 h-14 text-lg' : 'w-10 h-10 text-sm';

  const symbol =
    avatarId === 'crest_tower'
      ? '♜'
      : avatarId === 'crest_moon'
        ? '☾'
        : avatarId === 'crest_lantern'
          ? '◈'
          : avatarId === 'crest_crown'
            ? '♛'
            : avatarId === 'crest_dagger'
              ? '✦'
              : '🐺';

  return (
    <div
      className={`${dim} rounded-lg bg-[#1A202E] border border-white/10 flex items-center justify-center shrink-0 select-none text-amber-400`}
      aria-hidden="true"
    >
      <span>{symbol}</span>
    </div>
  );
}
