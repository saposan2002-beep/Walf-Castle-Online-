import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Crown, LogIn, LogOut, Save, Trophy, UserCheck } from 'lucide-react';
import {
  fetchLeaderboard,
  fetchUserMatches,
  signOutAccount,
  syncLeaderboardEntry,
  updateUserSettings,
  type LeaderboardEntry,
  type MatchRecordItem,
  type UserProfileDoc,
} from '../lib/firebase';
import { soundFx } from '../lib/sound';
import { FACTION_LABELS_AR } from '../shared/roles';
import { AVATAR_CRESTS, PlayerCrestBadge } from './RoleSigil';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  user: User | null;
  profile: UserProfileDoc | null;
  guestName: string;
  guestAvatarId: string;
  guestSound: boolean;
  guestAutoMute: boolean;
  onUpdateGuest: (next: {
    name: string;
    avatarId: string;
    sound: boolean;
    autoMute: boolean;
  }) => void;
  onProfileSaved: (updated: UserProfileDoc) => void;
  onOpenAuthScreen: () => void;
  onSignedOut?: () => void;
}

export function ProfileView({
  user,
  profile,
  guestName,
  guestAvatarId,
  guestSound,
  guestAutoMute,
  onUpdateGuest,
  onProfileSaved,
  onOpenAuthScreen,
  onSignedOut,
}: ProfileViewProps) {
  const [nameInput, setNameInput] = useState(profile?.displayName ?? guestName);
  const [avatarInput, setAvatarInput] = useState(profile?.avatarId ?? guestAvatarId);
  const [soundInput, setSoundInput] = useState(profile?.soundEnabled ?? guestSound);

  const [matches, setMatches] = useState<MatchRecordItem[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(profile?.displayName ?? guestName);
    setAvatarInput(profile?.avatarId ?? guestAvatarId);
    setSoundInput(profile?.soundEnabled ?? guestSound);
  }, [profile, guestName, guestAvatarId, guestSound]);

  useEffect(() => {
    let active = true;
    setLoadingLeaderboard(true);
    fetchLeaderboard(15)
      .then((entries) => {
        if (active) setLeaderboard(entries);
      })
      .catch(() => {
        if (active) setLeaderboard([]);
      })
      .finally(() => {
        if (active) setLoadingLeaderboard(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setMatches([]);
      return;
    }
    if (profile) {
      void syncLeaderboardEntry(profile).catch(() => {});
    }
    setLoadingMatches(true);
    fetchUserMatches(user.uid)
      .then((list) => setMatches(list))
      .catch(() => setMatches([]))
      .finally(() => setLoadingMatches(false));
  }, [user, profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const cleanName = nameInput.trim().slice(0, 40) || 'حارس القلعة';
    soundFx.enabled = soundInput;

    const preservedAutoMute = profile?.voiceAutoMute ?? guestAutoMute;

    if (user && profile) {
      setSaving(true);
      try {
        await updateUserSettings(
          user.uid,
          {
            displayName: cleanName,
            avatarId: avatarInput,
            soundEnabled: soundInput,
            voiceAutoMute: preservedAutoMute,
          },
          profile,
        );
        const updatedProfile = {
          ...profile,
          displayName: cleanName,
          avatarId: avatarInput,
          soundEnabled: soundInput,
          voiceAutoMute: preservedAutoMute,
        };
        onProfileSaved(updatedProfile);
        fetchLeaderboard(15).then(setLeaderboard).catch(() => {});
        setNotice('تم حفظ إعدادات حسابك في القلعة بنجاح.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
      } finally {
        setSaving(false);
      }
    } else {
      onUpdateGuest({
        name: cleanName,
        avatarId: avatarInput,
        sound: soundInput,
        autoMute: preservedAutoMute,
      });
      setNotice('تم تحديث بيانات اللاعب المحلية.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
        <div>
          <h1 className="text-3xl font-display fantasy-gold-text">الملف الشخصي والإعدادات</h1>
          <p className="text-sm text-slate-400 mt-1">
            تخصيص اسمك وشعارك وإعدادات الصوت، ومراجعة سجل انتصاراتك ومبارياتك السابقة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <PWAInstallButton />
          {user ? (
            <button
              type="button"
              onClick={async () => {
                await signOutAccount();
                onSignedOut?.();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 fantasy-inset rounded-lg text-xs font-semibold text-slate-200 hover:text-rose-300 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                soundFx.playTick();
                onOpenAuthScreen();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 fantasy-cta font-bold rounded-lg text-sm transition-colors whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل الدخول</span>
            </button>
          )}
        </div>
      </div>
      <div className="fantasy-divider" />

      {/* Stats Strip (when signed in) */}
      {profile && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl fantasy-panel">
            <div className="text-xs text-slate-400">إجمالي المباريات</div>
            <div className="text-2xl font-mono-num text-[#F1EDE4] mt-1">{profile.gamesPlayed}</div>
          </div>
          <div className="p-4 rounded-xl fantasy-panel">
            <div className="text-xs text-slate-400">الانتصارات</div>
            <div className="text-2xl font-mono-num text-amber-400 mt-1">{profile.wins}</div>
          </div>
          <div className="p-4 rounded-xl fantasy-panel">
            <div className="text-xs text-slate-400">انتصارات القرويين</div>
            <div className="text-2xl font-mono-num text-emerald-400 mt-1">{profile.villagerWins}</div>
          </div>
          <div className="p-4 rounded-xl fantasy-panel">
            <div className="text-xs text-slate-400">انتصارات الذئاب</div>
            <div className="text-2xl font-mono-num text-rose-400 mt-1">{profile.wolfWins}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Settings Form */}
        <form
          onSubmit={handleSave}
          className="p-6 rounded-2xl fantasy-panel space-y-5"
        >
          <div className="flex items-center gap-3">
            <PlayerCrestBadge avatarId={avatarInput} size="lg" />
            <div>
              <h2 className="text-xl font-display text-[#F1EDE4]">هوية اللاعب</h2>
              <p className="text-xs text-slate-400 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                <span>{user ? (user.email || user.displayName || 'حساب مسجّل') : 'وضع الضيف (تُحفظ الإعدادات على هذا المتصفح)'}</span>
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1.5">الاسم الظاهر في الغرف</label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              maxLength={40}
              className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#F1EDE4] focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-2">اختر شعارك الشخصي</label>
            <div className="grid grid-cols-3 gap-2">
              {AVATAR_CRESTS.map((crest) => (
                <button
                  key={crest.id}
                  type="button"
                  onClick={() => setAvatarInput(crest.id)}
                  className={`p-2.5 rounded-lg border flex items-center gap-2 text-xs transition-colors ${
                    avatarInput === crest.id
                      ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                      : 'fantasy-inset text-slate-300'
                  }`}
                >
                  <PlayerCrestBadge avatarId={crest.id} size="sm" />
                  <span className="truncate">{crest.labelAr}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-center justify-between gap-3 p-3 rounded-lg fantasy-inset cursor-pointer">
              <span className="text-sm text-slate-200">المؤثرات الصوتية للمراحل والدردشة</span>
              <input
                type="checkbox"
                checked={soundInput}
                onChange={(e) => setSoundInput(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
            </label>
          </div>

          {notice && <div className="text-xs text-emerald-400">{notice}</div>}
          {errorMsg && <div className="text-xs text-rose-400">{errorMsg}</div>}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-5 fantasy-cta disabled:opacity-50 font-bold rounded-xl text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
          </button>
        </form>

        {/* Match History */}
        <div className="p-6 rounded-2xl fantasy-panel space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h2 className="text-xl font-display text-[#F1EDE4]">سجل المباريات المحفوظة</h2>
          </div>

          {!user ? (
            <p className="text-sm text-slate-400 py-8 text-center leading-relaxed">
              سجّل الدخول بحساب Google لحفظ إحصائياتك وسجل مبارياتك عبر جميع الأجهزة.
            </p>
          ) : loadingMatches ? (
            <p className="text-sm text-slate-400 py-8 text-center">جاري تحميل السجل...</p>
          ) : matches.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              لم تُسجل مباريات مكتملة بعد. خض مباراتك الأولى في القلعة!
            </p>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pl-1">
              {matches.map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl fantasy-inset space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#F1EDE4] truncate">{m.roomName}</span>
                    <span
                      className={`text-xs font-semibold ${
                        m.won ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {m.won ? 'انتصار' : 'هزيمة'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    الدور: {m.myRole} · {FACTION_LABELS_AR[m.winnerFaction]} ·{' '}
                    <span className="font-mono-num">{m.playerCount}</span> لاعبين ·{' '}
                    {m.mode === 'online' ? 'عبر الإنترنت' : 'هاتف واحد'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Public Leaderboard */}
      <div className="p-6 rounded-2xl fantasy-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-400" />
            <h2 className="text-xl font-display text-[#F1EDE4]">لوحة المتصدرين في القلعة</h2>
          </div>
          <span className="text-xs text-slate-400">أعلى 15 لاعباً حسب الانتصارات</span>
        </div>

        {loadingLeaderboard ? (
          <p className="text-sm text-slate-400 py-6 text-center">جاري تحميل لوحة المتصدرين...</p>
        ) : leaderboard.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">
            لم يُسجل أي متصدر بعد. سجّل الدخول وأكمل مباراة لتظهر في لوحة الشرف.
          </p>
        ) : (
          <div className="space-y-2.5">
            {leaderboard.map((entry, idx) => {
              const winRate =
                entry.gamesPlayed > 0
                  ? Math.round((entry.wins / entry.gamesPlayed) * 100)
                  : 0;
              const isMe = Boolean(user && entry.uid === user.uid);
              return (
                <div
                  key={entry.uid}
                  className={`p-3 rounded-xl fantasy-inset flex items-center justify-between gap-3 ${
                    isMe ? 'border-amber-400/50 bg-amber-500/10' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 text-center font-mono-num text-sm font-bold text-amber-400 shrink-0">
                      #{idx + 1}
                    </span>
                    <PlayerCrestBadge avatarId={entry.avatarId} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#F1EDE4] truncate">
                        {entry.displayName}
                      </div>
                      <div className="text-xs text-slate-400">
                        <span className="font-mono-num">{entry.gamesPlayed}</span> مباراة ·
                        نسبة الفوز <span className="font-mono-num">{winRate}%</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="font-mono-num text-base font-bold text-amber-300">
                      {entry.wins}
                    </div>
                    <div className="text-xs text-slate-400">انتصار</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
