import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Globe, Home, Radio, ScrollText, Shield, Smartphone, UserRound, VenetianMask } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineArena } from './components/OfflineArena';
import { OnlineArena } from './components/OnlineArena';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ProfileView } from './components/ProfileView';
import { RolesEncyclopedia } from './components/RolesEncyclopedia';
import { RulesGuide } from './components/RulesGuide';
import {
  getOrCreateUserProfile,
  recordCompletedMatch,
  subscribeAuth,
  type UserProfileDoc,
} from './lib/firebase';
import { soundFx } from './lib/sound';
import { ROLE_DEFINITIONS } from './shared/roles';
import type { AuthoritativeGameState, SanitizedGameView } from './shared/types';

type AppTab = 'home' | 'offline' | 'online' | 'roles' | 'rules' | 'profile';

const GUEST_ENTERED_KEY = 'wolf_castle_guest_entered';

function getOrCreateGuestPlayerId(): string {
  const key = 'wolf_castle_guest_id';
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const generated = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  localStorage.setItem(key, generated);
  return generated;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('room') || sessionStorage.getItem('wolf_castle_active_room_code')) {
      return 'online';
    }
    return 'home';
  });
  const [inOnlineRoom, setInOnlineRoom] = useState(false);
  const leaveOnlineRoomRef = useRef<(() => void) | null>(null);
  const handleRoomStatusChange = useCallback((inRoom: boolean, leaveFn: () => void) => {
    setInOnlineRoom(inRoom);
    leaveOnlineRoomRef.current = leaveFn;
  }, []);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authScreenOpen, setAuthScreenOpen] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('room') || sessionStorage.getItem('wolf_castle_active_room_code')) {
      return false;
    }
    return localStorage.getItem(GUEST_ENTERED_KEY) !== 'true';
  });

  const [guestName, setGuestName] = useState(
    () => localStorage.getItem('wolf_castle_guest_name') || 'حارس القلعة',
  );
  const [guestAvatarId, setGuestAvatarId] = useState(
    () => localStorage.getItem('wolf_castle_guest_avatar') || 'crest_wolf',
  );
  const [guestSound, setGuestSound] = useState(
    () => localStorage.getItem('wolf_castle_guest_sound') !== 'false',
  );
  const [guestAutoMute, setGuestAutoMute] = useState(
    () => localStorage.getItem('wolf_castle_guest_automute') === 'true',
  );
  const [guestId] = useState<string>(getOrCreateGuestPlayerId);
  const guestSoundRef = useRef(guestSound);
  guestSoundRef.current = guestSound;

  useEffect(() => {
    const unsub = subscribeAuth(async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setAuthScreenOpen(false);
        try {
          const prof = await getOrCreateUserProfile(firebaseUser);
          setProfile(prof);
          soundFx.enabled = prof.soundEnabled;
        } catch {
          setProfile(null);
        }
      } else {
        setProfile(null);
        soundFx.enabled = guestSoundRef.current;
      }
    });
    return unsub;
  }, []);

  const effectivePlayerId = user?.uid ?? guestId;
  const effectivePlayerName = profile?.displayName ?? guestName;
  const effectiveAvatarId = profile?.avatarId ?? guestAvatarId;

  const handleUpdateGuest = (next: {
    name: string;
    avatarId: string;
    sound: boolean;
    autoMute: boolean;
  }) => {
    setGuestName(next.name);
    setGuestAvatarId(next.avatarId);
    setGuestSound(next.sound);
    setGuestAutoMute(next.autoMute);
    localStorage.setItem('wolf_castle_guest_name', next.name);
    localStorage.setItem('wolf_castle_guest_avatar', next.avatarId);
    localStorage.setItem('wolf_castle_guest_sound', String(next.sound));
    localStorage.setItem('wolf_castle_guest_automute', String(next.autoMute));
  };

  const handleOnlineMatchFinished = useCallback(
    async (view: SanitizedGameView) => {
      if (!user || !profile || !view.result || !view.viewerRole || !view.viewerFaction) return;
      const won = view.result.winnerPlayerIds.includes(effectivePlayerId);
      const winnerFaction =
        view.result.winnerFaction === 'lovers' ? 'independent' : view.result.winnerFaction;
      try {
        await recordCompletedMatch(user.uid, profile, {
          roomName: view.roomName,
          mode: 'online',
          winnerFaction,
          winReason: view.result.winReasonAr,
          playerCount: view.players.length,
          myRole: ROLE_DEFINITIONS[view.viewerRole].nameAr,
          myFaction: view.viewerFaction,
          won,
          roundsCount: Math.max(1, view.round),
        });
        const refreshed = await getOrCreateUserProfile(user);
        setProfile(refreshed);
      } catch {
        // Non-blocking stats save
      }
    },
    [user, profile, effectivePlayerId],
  );

  const handleOfflineMatchFinished = useCallback(
    async (state: AuthoritativeGameState) => {
      if (!user || !profile || !state.result) return;
      const host = state.players[0];
      if (!host?.role) return;
      const won = state.result.winnerPlayerIds.includes(host.id);
      const winnerFaction =
        state.result.winnerFaction === 'lovers' ? 'independent' : state.result.winnerFaction;
      try {
        await recordCompletedMatch(user.uid, profile, {
          roomName: state.roomName,
          mode: 'offline',
          winnerFaction,
          winReason: state.result.winReasonAr,
          playerCount: state.players.length,
          myRole: ROLE_DEFINITIONS[host.role].nameAr,
          myFaction: ROLE_DEFINITIONS[host.role].faction,
          won,
          roundsCount: Math.max(1, state.round),
        });
        const refreshed = await getOrCreateUserProfile(user);
        setProfile(refreshed);
      } catch {
        // Non-blocking stats save
      }
    },
    [user, profile],
  );

  const hasEnteredGuestBefore = localStorage.getItem(GUEST_ENTERED_KEY) === 'true';

  if (authScreenOpen && !authReady) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#080A0F] text-[#F3EDE0] gap-4">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border border-amber-500/40 bg-[#121722]">
            <img
              src="/src/assets/images/card_back_crest_1797361351980.jpg"
              alt="شعار قلعة الذئاب"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="text-sm font-display fantasy-gold-text">قلعة الذئاب</p>
        </div>
      </ErrorBoundary>
    );
  }

  if (authScreenOpen && !user) {
    return (
      <ErrorBoundary>
        <AuthScreen
          isModalOverlay={hasEnteredGuestBefore}
          onSuccess={() => {
            setAuthScreenOpen(false);
          }}
          onContinueAsGuest={() => {
            localStorage.setItem(GUEST_ENTERED_KEY, 'true');
            setAuthScreenOpen(false);
          }}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#080A0F] text-[#F3EDE0]">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#080A0F]/92 backdrop-blur-md border-b border-amber-500/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
            {/* Brand Title */}
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="text-xl font-display font-bold fantasy-gold-text hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              قلعة الذئاب · Wolf Castle
            </button>

            {/* Primary Action */}
            <div className="flex items-center shrink-0">
              {inOnlineRoom ? (
                <button
                  type="button"
                  onClick={() => leaveOnlineRoomRef.current?.()}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-600 border border-rose-400/40 text-white font-bold rounded-lg text-xs transition-colors whitespace-nowrap shrink-0"
                >
                  خروج
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('online')}
                  className="px-4 py-2 fantasy-cta font-bold rounded-lg text-xs transition-colors whitespace-nowrap shrink-0"
                >
                  دخول الغرف
                </button>
              )}
            </div>
          </div>
        </header>

        <OfflineIndicator />

        {/* Active Online Room Return Strip when browsing other tabs */}
        {inOnlineRoom && activeTab !== 'online' && (
          <div className="bg-[#121722] border-b border-amber-500/30 px-4 sm:px-6 py-2.5">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-200">
                <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>أنت متصل حالياً في غرفة مباشرة والصوت مستمر دون انقطاع.</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('online')}
                className="px-3.5 py-1.5 fantasy-cta font-bold rounded-lg text-xs whitespace-nowrap shrink-0"
              >
                العودة إلى الغرفة
              </button>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 pb-14 flex flex-col">
          {activeTab === 'home' && (
            <section className="relative flex-1 flex flex-col justify-between overflow-hidden">
              <div className="absolute inset-0 pointer-events-none">
                <img
                  src="/src/assets/images/castle_hero_backdrop_1797361350703.jpg"
                  alt="قلعة Wolf Castle تحت ضوء القمر"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center opacity-50"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080A0F] via-[#080A0F]/70 to-[#080A0F]/45" />
              </div>

              {/* Hero Narrative */}
              <div className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-12 sm:pt-20 pb-8 space-y-6">
                <div className="max-w-2xl space-y-4">
                  <div className="text-xs text-amber-400 font-semibold tracking-wide flex items-center gap-2">
                    <Shield className="w-3.5 h-3.5" />
                    <span>استنتاج اجتماعي · خداع استراتيجي · 17 شخصية سرية</span>
                  </div>
                  <h1 className="text-4xl sm:text-6xl font-display font-bold fantasy-gold-text leading-tight">
                    قلعة الذئاب — من ينجو حتى الفجر؟
                  </h1>
                  <p className="text-base sm:text-lg text-slate-200 leading-relaxed">
                    في ليالي القلعة الغامضة يتخفى الذئاب بين القرويين، بينما تحوك الشخصيات المستقلة خططها السرية. حلل النوايا، احمِ حلفاءك، واحسم المصير بالتصويت.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <PWAInstallButton />
                  {!user && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playTick();
                        setAuthScreenOpen(true);
                      }}
                      className="min-h-[40px] px-3 py-2 text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-4 transition-colors"
                    >
                      تسجيل الدخول بحساب جوجل أو أبل
                    </button>
                  )}
                </div>
              </div>

              {/* Two Mode Buttons Positioned Directly Above Bottom Navigation Bar */}
              <div className="relative z-10 w-full border-t border-amber-500/20 bg-[#080A0F]/85 backdrop-blur-md">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 grid grid-cols-2 gap-3 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playTick();
                      setActiveTab('offline');
                    }}
                    className="relative overflow-hidden min-h-[64px] px-3.5 sm:px-5 py-3 rounded-xl fantasy-panel hover:border-amber-400/70 transition-colors flex flex-col sm:flex-row items-center sm:items-center justify-center sm:justify-start gap-2 sm:gap-3.5 text-center sm:text-right group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-base font-display font-bold fantasy-gold-text truncate">
                        اللعب بدون انترنت
                      </div>
                      <div className="hidden sm:block text-xs text-slate-400 truncate mt-0.5">
                        هاتف واحد · نفس المكان
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playTick();
                      setActiveTab('online');
                    }}
                    className="relative overflow-hidden min-h-[64px] px-3.5 sm:px-5 py-3 rounded-xl fantasy-panel border-amber-400/45 bg-amber-500/10 hover:bg-amber-500/15 hover:border-amber-400/80 transition-colors flex flex-col sm:flex-row items-center sm:items-center justify-center sm:justify-start gap-2 sm:gap-3.5 text-center sm:text-right group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <div className="w-10 h-10 rounded-lg bg-rose-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-base font-display font-bold fantasy-gold-text truncate">
                        اللعب عبر الانترنت
                      </div>
                      <div className="hidden sm:block text-xs text-slate-400 truncate mt-0.5">
                        غرف مباشرة · تواصل صوتي
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'offline' && (
            <OfflineArena
              onExitHome={() => setActiveTab('home')}
              onMatchFinished={handleOfflineMatchFinished}
            />
          )}

          {(activeTab === 'online' || inOnlineRoom) && (
            <div className={activeTab === 'online' ? '' : 'hidden'}>
              <OnlineArena
                playerId={effectivePlayerId}
                playerName={effectivePlayerName}
                avatarId={effectiveAvatarId}
                firebaseUser={user}
                onRoomStatusChange={handleRoomStatusChange}
                onExitHome={() => {
                  setInOnlineRoom(false);
                  leaveOnlineRoomRef.current = null;
                  setActiveTab('home');
                }}
                onMatchFinished={handleOnlineMatchFinished}
              />
            </div>
          )}

          {activeTab === 'roles' && <RolesEncyclopedia />}

          {activeTab === 'rules' && <RulesGuide />}

          {activeTab === 'profile' && (
            <ProfileView
              user={user}
              profile={profile}
              guestName={guestName}
              guestAvatarId={guestAvatarId}
              guestSound={guestSound}
              guestAutoMute={guestAutoMute}
              onUpdateGuest={handleUpdateGuest}
              onProfileSaved={setProfile}
              onOpenAuthScreen={() => setAuthScreenOpen(true)}
              onSignedOut={() => {
                localStorage.removeItem(GUEST_ENTERED_KEY);
                setAuthScreenOpen(true);
              }}
            />
          )}
        </main>

        {/* Bottom Icon-Only Navigation Bar */}
        <nav
          aria-label="التنقل الرئيسي"
          className="fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#0B0F17]/95 backdrop-blur-md border-t border-amber-500/25"
        >
          <div className="max-w-lg mx-auto h-full px-4 grid grid-cols-4 items-center gap-2">
            {(
              [
                { id: 'home', label: 'الرئيسية', Icon: Home },
                { id: 'roles', label: 'موسوعة الأدوار', Icon: VenetianMask },
                { id: 'rules', label: 'قواعد اللعب', Icon: ScrollText },
                { id: 'profile', label: 'الملف الشخصي', Icon: UserRound },
              ] as const
            ).map(({ id, label, Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    soundFx.playTick();
                    setActiveTab(id);
                  }}
                  className={`relative min-h-[44px] h-11 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isActive
                      ? 'text-amber-300 bg-amber-500/15 border border-amber-400/40'
                      : 'text-slate-400 hover:text-amber-200 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 w-7 h-0.5 rounded-full bg-amber-400"
                    />
                  )}
                  <Icon className="w-5 h-5" strokeWidth={isActive ? 2.25 : 1.75} />
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </ErrorBoundary>
  );
}
