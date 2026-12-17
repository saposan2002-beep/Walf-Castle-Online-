import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Home, Radio, ScrollText, Shield, UserRound, VenetianMask } from 'lucide-react';
import { ApkAuthBridge, AuthScreen } from './components/AuthScreen';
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
  subscribeNativeAuthDeepLink,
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
  const [apkAuthMode, setApkAuthMode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('apk_auth');
  });
  const [nativeAuthError, setNativeAuthError] = useState<string | null>(null);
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
    const unsubAuth = subscribeAuth(async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setAuthScreenOpen(false);
        setNativeAuthError(null);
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

    const unsubDeepLink = subscribeNativeAuthDeepLink({
      onSuccess: () => {
        setNativeAuthError(null);
        setAuthScreenOpen(false);
      },
      onError: (message) => {
        setNativeAuthError(message);
        setAuthScreenOpen(true);
      },
    });

    return () => {
      unsubAuth();
      unsubDeepLink();
    };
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

  if (apkAuthMode === 'google') {
    return (
      <ErrorBoundary>
        <ApkAuthBridge
          onCancel={() => {
            window.history.replaceState({}, '', window.location.pathname);
            setApkAuthMode(null);
          }}
        />
      </ErrorBoundary>
    );
  }

  const hasEnteredGuestBefore = localStorage.getItem(GUEST_ENTERED_KEY) === 'true';

  const WOLF_TEAM_IMAGE = '/src/assets/images/faction_werewolf_1797361350199.jpg';

  if (authScreenOpen && !authReady) {
    return (
      <ErrorBoundary>
        <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#080A0F] text-[#F3EDE0] gap-4 px-4">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border border-amber-500/45 bg-[#121722] shadow-lg">
            <img
              src={WOLF_TEAM_IMAGE}
              alt="شعار قلعة الذئاب"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <p className="text-base font-display fantasy-gold-text">قلعة الذئاب</p>
        </div>
      </ErrorBoundary>
    );
  }

  if (authScreenOpen && !user) {
    return (
      <ErrorBoundary>
        <AuthScreen
          isModalOverlay={hasEnteredGuestBefore}
          externalError={nativeAuthError}
          onSuccess={() => {
            setNativeAuthError(null);
            setAuthScreenOpen(false);
          }}
          onContinueAsGuest={() => {
            setNativeAuthError(null);
            localStorage.setItem(GUEST_ENTERED_KEY, 'true');
            setAuthScreenOpen(false);
          }}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-[100dvh] flex flex-col bg-[#080A0F] text-[#F3EDE0]">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 pt-safe bg-[#080A0F]/92 backdrop-blur-md border-b border-amber-500/20">
          <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-3 sm:gap-8">
            {/* Brand Title */}
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2.5 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg overflow-hidden border border-amber-500/45 bg-[#121722] shrink-0">
                <img
                  src={WOLF_TEAM_IMAGE}
                  alt="قلعة الذئاب"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
              </span>
              <span className="text-base sm:text-xl font-display font-bold fantasy-gold-text">
                قلعة الذئاب
                <span className="hidden sm:inline"> · Wolf Castle</span>
              </span>
            </button>

            {/* Primary Action */}
            <div className="flex items-center shrink-0">
              {inOnlineRoom ? (
                <button
                  type="button"
                  onClick={() => leaveOnlineRoomRef.current?.()}
                  className="px-5 py-1.5 sm:py-2 fantasy-btn-crimson font-bold rounded-xl text-xs whitespace-nowrap shrink-0"
                >
                  خروج
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('online')}
                  className="px-5 py-1.5 sm:py-2 fantasy-cta font-bold rounded-xl text-xs whitespace-nowrap shrink-0"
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
          <div className="bg-[#121722] border-b border-amber-500/30 px-4 sm:px-6 py-2">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-amber-200">
                <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>أنت متصل حالياً في غرفة مباشرة والصوت مستمر دون انقطاع.</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('online')}
                className="px-5 py-1.5 fantasy-cta font-bold rounded-xl text-xs whitespace-nowrap shrink-0"
              >
                العودة إلى الغرفة
              </button>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] flex flex-col">
          {activeTab === 'home' && (
            <section className="relative flex-1 min-h-[calc(100dvh-6.5rem)] sm:min-h-[calc(100dvh-7rem)] flex flex-col justify-between overflow-hidden">
              {/* Atmospheric Wolf Team Backdrop */}
              <div className="absolute inset-0 pointer-events-none">
                <img
                  src={WOLF_TEAM_IMAGE}
                  alt="فريق الذئاب في قلعة الذئاب"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top opacity-35 sm:opacity-30"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080A0F] via-[#080A0F]/80 to-[#080A0F]/55" />
              </div>

              {/* Hero Content: Compact Mobile Fit & 2-Column Desktop Presence */}
              <div className="relative z-10 flex-1 flex items-center max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-10">
                <div className="w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-4 sm:gap-8 lg:gap-10">
                  {/* Narrative Column */}
                  <div className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-right space-y-3 sm:space-y-5">
                    {/* Mobile Wolf Emblem Portrait */}
                    <div className="lg:hidden w-28 h-28 sm:w-36 sm:h-36 rounded-2xl overflow-hidden border border-amber-500/45 bg-[#121722] shadow-[0_12px_36px_rgba(0,0,0,0.65)] shrink-0">
                      <img
                        src={WOLF_TEAM_IMAGE}
                        alt="شعار فريق الذئاب"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>

                    <div className="text-[11px] sm:text-xs text-amber-400 font-semibold tracking-wide flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 shrink-0" />
                      <span>17 شخصية سرية · خداع استراتيجي · صوت فوري</span>
                    </div>

                    <h1 className="text-2xl sm:text-4xl lg:text-6xl font-display font-bold fantasy-gold-text leading-snug lg:leading-tight">
                      قلعة الذئاب — من ينجو حتى الفجر؟
                    </h1>

                    <p className="text-xs sm:text-base lg:text-lg text-slate-200/90 leading-relaxed max-w-md lg:max-w-xl">
                      في ليالي القلعة الغامضة يتخفى الذئاب بين القرويين، بينما تحوك الشخصيات المستقلة خططها السرية. حلل النوايا، احمِ حلفاءك، واحسم المصير بالتصويت.
                    </p>

                    <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-0.5">
                      <PWAInstallButton />
                      {!user && (
                        <button
                          type="button"
                          onClick={() => {
                            soundFx.playTick();
                            setAuthScreenOpen(true);
                          }}
                          className="min-h-[40px] px-5 py-2 rounded-xl fantasy-btn-obsidian text-xs font-bold whitespace-nowrap"
                        >
                          تسجيل الدخول بحساب جوجل
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Desktop Focal Wolf Team Portrait */}
                  <div className="hidden lg:flex lg:col-span-5 justify-end">
                    <div className="w-full max-w-sm aspect-square rounded-3xl overflow-hidden border border-amber-500/40 bg-[#121722] shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
                      <img
                        src={WOLF_TEAM_IMAGE}
                        alt="فريق الذئاب"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Two Ornate Mode Graphic Buttons Positioned Directly Above Bottom Navigation Bar */}
              <div className="relative z-10 w-full bg-gradient-to-t from-[#080A0F] via-[#080A0F]/80 to-transparent">
                <div className="max-w-md sm:max-w-xl mx-auto px-3 sm:px-6 pt-1 pb-2.5 sm:pb-4 grid grid-cols-2 items-center gap-2 sm:gap-5">
                  <button
                    type="button"
                    aria-label="اللعب بدون انترنت — OFFLINE"
                    title="اللعب بدون انترنت"
                    onClick={() => {
                      soundFx.playTick();
                      setActiveTab('offline');
                    }}
                    className="group relative flex items-center justify-center p-0 bg-transparent border-0 rounded-2xl transition-transform duration-150 hover:scale-[1.03] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <img
                      src="/assets/btn-offline.png"
                      alt="OFFLINE — اللعب بدون انترنت"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-auto max-h-[104px] sm:max-h-[132px] object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.85)] group-hover:brightness-110 transition-[filter] duration-150 select-none"
                    />
                  </button>

                  <button
                    type="button"
                    aria-label="اللعب عبر الانترنت — ONLINE"
                    title="اللعب عبر الانترنت"
                    onClick={() => {
                      soundFx.playTick();
                      setActiveTab('online');
                    }}
                    className="group relative flex items-center justify-center p-0 bg-transparent border-0 rounded-2xl transition-transform duration-150 hover:scale-[1.03] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <img
                      src="/assets/btn-online.png"
                      alt="ONLINE — اللعب عبر الانترنت"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-auto max-h-[104px] sm:max-h-[132px] object-contain drop-shadow-[0_10px_24px_rgba(212,175,55,0.28)] group-hover:brightness-110 transition-[filter] duration-150 select-none"
                    />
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
          className="fixed bottom-0 left-0 right-0 z-40 pb-safe bg-[#0B0F17]/95 backdrop-blur-md border-t border-amber-500/25"
        >
          <div className="max-w-lg mx-auto h-14 px-4 grid grid-cols-4 items-center gap-2">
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
                  className={`relative min-h-[44px] h-11 rounded-xl flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isActive ? 'fantasy-nav-btn-active' : 'fantasy-nav-btn'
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
