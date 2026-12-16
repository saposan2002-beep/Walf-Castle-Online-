import React, { useEffect, useState } from 'react';
import {
  Clock,
  Eye,
  Flame,
  Moon,
  ShieldAlert,
  Sun,
  Trash2,
  UserPlus,
  Vote,
} from 'lucide-react';
import {
  beginDiscussionPhase,
  beginVotingPhase,
  buildSanitizedGameView,
  createInitialGameState,
  resolveHunterShot,
  resolveNightPhase,
  resolveVotingPhase,
  startMatch,
  submitDayVote,
  submitNightAction,
  type NightActionPayload,
} from '../shared/engine';
import { DEFAULT_ROOM_SETTINGS, FACTION_LABELS_AR, ROLE_DEFINITIONS } from '../shared/roles';
import type { AuthoritativeGameState, RoomSettings } from '../shared/types';
import { soundFx } from '../lib/sound';
import { NightActionPanel } from './NightActionPanel';
import { ResultsBoard } from './ResultsBoard';
import { AVATAR_CRESTS, PlayerCrestBadge, RoleSigil } from './RoleSigil';
import { RoomSettingsPanel } from './RoomSettingsPanel';

interface DraftPlayer {
  id: string;
  name: string;
  avatarId: string;
}

const DEFAULT_OFFLINE_PLAYERS: DraftPlayer[] = [
  { id: 'off_1', name: 'طارق', avatarId: 'crest_wolf' },
  { id: 'off_2', name: 'ليلى', avatarId: 'crest_moon' },
  { id: 'off_3', name: 'فارس', avatarId: 'crest_tower' },
  { id: 'off_4', name: 'نورا', avatarId: 'crest_lantern' },
  { id: 'off_5', name: 'سالم', avatarId: 'crest_crown' },
  { id: 'off_6', name: 'ريم', avatarId: 'crest_dagger' },
];

const OFFLINE_SESSION_STORAGE_KEY = 'wolf_castle_offline_session';

interface SavedOfflineSession {
  gameState: AuthoritativeGameState;
  turnIndex: number;
  discussionSecondsLeft: number;
}

function loadSavedOfflineSession(): SavedOfflineSession | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedOfflineSession;
    if (
      !parsed?.gameState ||
      !Array.isArray(parsed.gameState.players) ||
      parsed.gameState.players.length < 4
    ) {
      return null;
    }
    return {
      gameState: parsed.gameState,
      turnIndex: typeof parsed.turnIndex === 'number' ? Math.max(0, parsed.turnIndex) : 0,
      discussionSecondsLeft:
        typeof parsed.discussionSecondsLeft === 'number' ? parsed.discussionSecondsLeft : 90,
    };
  } catch {
    return null;
  }
}

export function OfflineArena({
  onExitHome,
  onMatchFinished,
}: {
  onExitHome: () => void;
  onMatchFinished?: (state: AuthoritativeGameState) => void;
}) {
  const [initialSaved] = useState<SavedOfflineSession | null>(() => loadSavedOfflineSession());
  const [draftPlayers, setDraftPlayers] = useState<DraftPlayer[]>(DEFAULT_OFFLINE_PLAYERS);
  const [newName, setNewName] = useState('');
  const [settings, setSettings] = useState<RoomSettings>({ ...DEFAULT_ROOM_SETTINGS });
  const [setupError, setSetupError] = useState<string | null>(null);

  const [gameState, setGameState] = useState<AuthoritativeGameState | null>(
    () => initialSaved?.gameState ?? null,
  );
  // Pass-and-play turn pointer & privacy curtain
  const [turnIndex, setTurnIndex] = useState(() => initialSaved?.turnIndex ?? 0);
  const [isCardRevealed, setIsCardRevealed] = useState(false);
  const [seerVisionBanner, setSeerVisionBanner] = useState<{
    titleAr: string;
    detailAr: string;
    nextState: AuthoritativeGameState;
  } | null>(null);
  const [discussionSecondsLeft, setDiscussionSecondsLeft] = useState(
    () => initialSaved?.discussionSecondsLeft ?? 90,
  );
  const [discussionPaused, setDiscussionPaused] = useState(false);
  const [recordedMatch, setRecordedMatch] = useState(
    () => initialSaved?.gameState?.phase === 'results',
  );

  // Auto-persist active offline match to localStorage
  useEffect(() => {
    try {
      if (!gameState) {
        localStorage.removeItem(OFFLINE_SESSION_STORAGE_KEY);
      } else {
        localStorage.setItem(
          OFFLINE_SESSION_STORAGE_KEY,
          JSON.stringify({
            gameState,
            turnIndex,
            discussionSecondsLeft,
          } satisfies SavedOfflineSession),
        );
      }
    } catch {
      // Ignore storage quota failure
    }
  }, [gameState, turnIndex, discussionSecondsLeft]);

  const handleResetSession = () => {
    localStorage.removeItem(OFFLINE_SESSION_STORAGE_KEY);
    setGameState(null);
    setTurnIndex(0);
    setIsCardRevealed(false);
    setSeerVisionBanner(null);
    setRecordedMatch(false);
    soundFx.playTick();
  };

  // Sync discussion countdown when entering day_discuss
  useEffect(() => {
    if (!gameState || gameState.phase !== 'day_discuss' || discussionPaused) return;
    const timer = window.setInterval(() => {
      setDiscussionSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gameState?.phase, discussionPaused]);

  useEffect(() => {
    if (gameState?.phase === 'results' && !recordedMatch) {
      setRecordedMatch(true);
      soundFx.playVictory();
      onMatchFinished?.(gameState);
    }
  }, [gameState, recordedMatch, onMatchFinished]);

  const addDraftPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim().slice(0, 28);
    if (!clean) return;
    if (draftPlayers.length >= 24) {
      setSetupError('الحد الأقصى للعب على هاتف واحد هو 24 لاعباً.');
      return;
    }
    const crest = AVATAR_CRESTS[draftPlayers.length % AVATAR_CRESTS.length].id;
    setDraftPlayers((prev) => [
      ...prev,
      { id: `off_${Date.now().toString(36)}_${prev.length}`, name: clean, avatarId: crest },
    ]);
    setNewName('');
    setSetupError(null);
    soundFx.playTick();
  };

  const removeDraftPlayer = (id: string) => {
    setDraftPlayers((prev) => prev.filter((p) => p.id !== id));
    soundFx.playTick();
  };

  const handleStartOfflineMatch = () => {
    if (draftPlayers.length < 4) {
      setSetupError('يجب إضافة 4 لاعبين على الأقل لبدء اللعب الجماعي.');
      return;
    }
    try {
      const initial = createInitialGameState({
        roomId: 'offline_local',
        roomCode: 'LOCAL',
        roomName: 'مجلس القلعة المحلي',
        mode: 'offline',
        hostPlayer: draftPlayers[0],
        settings,
      });
      for (let i = 1; i < draftPlayers.length; i++) {
        initial.players.push({
          id: draftPlayers[i].id,
          name: draftPlayers[i].name,
          avatarId: draftPlayers[i].avatarId,
          isHost: false,
          isReady: true,
          isConnected: true,
          isAlive: true,
          role: null,
          deathRound: null,
          deathCause: null,
          lastProtectedTargetId: null,
          witchHealUsed: false,
          witchPoisonUsed: false,
          dousedByArsonist: false,
          loverPartnerId: null,
          secretLogs: [],
          isMutedInVoice: false,
        });
      }
      startMatch(initial);
      setGameState(initial);
      setTurnIndex(0);
      setIsCardRevealed(false);
      setRecordedMatch(false);
      setSetupError(null);
      soundFx.playDawnChime();
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'تعذر بدء المباراة.');
    }
  };

  const cloneState = (s: AuthoritativeGameState): AuthoritativeGameState =>
    JSON.parse(JSON.stringify(s)) as AuthoritativeGameState;

  // SETUP SCREEN
  if (!gameState) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
          <div>
            <h1 className="text-3xl font-display fantasy-gold-text">
              اللعب دون إنترنت — هاتف واحد
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              يتناوب جميع الحاضرين على نفس الهاتف مع شاشة خصوصية تحجب دور كل لاعب عن البقية.
            </p>
          </div>
          <button
            type="button"
            onClick={onExitHome}
            className="px-4 py-2 text-xs font-semibold fantasy-inset rounded-lg text-slate-300 hover:text-amber-200 transition-colors"
          >
            العودة
          </button>
        </div>
        <div className="fantasy-divider" />

        {/* Players Roster */}
        <section className="p-5 sm:p-6 rounded-2xl fantasy-panel space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-display text-[#F1EDE4]">
              المشاركون ({draftPlayers.length} لاعب)
            </h2>
            <form onSubmit={addDraftPlayer} className="flex items-center gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="اسم اللاعب الجديد..."
                maxLength={28}
                className="fantasy-inset rounded-lg px-3.5 py-2 text-sm text-[#F1EDE4] placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 fantasy-cta font-bold rounded-lg text-sm transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>إضافة</span>
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {draftPlayers.map((p, idx) => (
              <div
                key={p.id}
                className="p-3 rounded-lg fantasy-inset flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <PlayerCrestBadge avatarId={p.avatarId} size="sm" />
                  <input
                    type="text"
                    value={p.name}
                    maxLength={28}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftPlayers((prev) =>
                        prev.map((item) => (item.id === p.id ? { ...item, name: val } : item)),
                      );
                    }}
                    className="bg-transparent text-sm font-semibold text-[#F1EDE4] focus:outline-none focus:border-b focus:border-amber-500 w-full min-w-0"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono-num text-slate-500">#{idx + 1}</span>
                  <button
                    type="button"
                    disabled={draftPlayers.length <= 4}
                    onClick={() => removeDraftPlayer(p.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-400 disabled:opacity-30 transition-colors"
                    aria-label={`حذف ${p.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Room Settings & Role Distribution */}
        <section className="p-5 sm:p-6 rounded-2xl fantasy-panel">
          <RoomSettingsPanel
            settings={settings}
            playerCount={draftPlayers.length}
            onChange={setSettings}
          />
        </section>

        {setupError && (
          <div className="p-4 rounded-lg bg-rose-950/50 border border-rose-500/40 text-sm text-rose-200">
            {setupError}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleStartOfflineMatch}
            className="px-7 py-3.5 fantasy-cta font-bold rounded-xl text-base transition-colors"
          >
            توزيع الأدوار السرية وبدء المباراة
          </button>
        </div>
      </div>
    );
  }

  // RESULTS PHASE
  if (gameState.phase === 'results' && gameState.result) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <ResultsBoard
          result={gameState.result}
          players={gameState.players}
          publicEvents={gameState.publicEvents}
          canReset={true}
          onPlayAgain={handleResetSession}
          onExitHome={() => {
            localStorage.removeItem(OFFLINE_SESSION_STORAGE_KEY);
            onExitHome();
          }}
        />
      </div>
    );
  }

  // NIGHT PHASE: Pass-and-Play (Round 1 combines Secret Role Reveal + Night Action/Skip)
  if (gameState.phase === 'night') {
    const alivePlayers = gameState.players.filter((p) => p.isAlive);
    const currentActor = alivePlayers[turnIndex] ?? alivePlayers[0];
    const view = buildSanitizedGameView(gameState, currentActor.id);
    const roleDef = view.viewerRole ? ROLE_DEFINITIONS[view.viewerRole] : null;
    const fellowWolves = view.players.filter(
      (p) =>
        p.id !== currentActor.id &&
        (p.visibleRole === 'werewolf' || p.visibleRole === 'white_wolf'),
    );
    const isFirstNight = gameState.round === 1;

    const advanceTurnOrResolve = (updatedState: AuthoritativeGameState) => {
      setSeerVisionBanner(null);
      setIsCardRevealed(false);

      if (turnIndex + 1 < alivePlayers.length) {
        setTurnIndex(turnIndex + 1);
        setGameState(updatedState);
      } else {
        resolveNightPhase(updatedState);
        setGameState(updatedState);
        setTurnIndex(0);
        if (updatedState.phase === 'day_announce') soundFx.playDawnChime();
      }
    };

    const handleSubmitNight = (action: NightActionPayload) => {
      const next = cloneState(gameState);
      submitNightAction(next, currentActor.id, action);
      soundFx.playTick();

      if (action.type === 'seer_inspect') {
        const updatedActor = next.players.find((p) => p.id === currentActor.id);
        const latestClue = updatedActor?.secretLogs[0];
        if (latestClue) {
          setSeerVisionBanner({
            titleAr: latestClue.titleAr,
            detailAr: latestClue.detailAr,
            nextState: next,
          });
          return;
        }
      }

      advanceTurnOrResolve(next);
    };

    return (
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center justify-between border-b border-amber-500/20 pb-4">
          <div className="flex items-center gap-2.5">
            <Moon className="w-5 h-5 text-indigo-300" />
            <span className="text-sm font-semibold text-[#F1EDE4]">
              {isFirstNight ? 'الليلة الأولى — توزيع الأدوار والإجراء' : `الليلة ${gameState.round}`} · دور{' '}
              {turnIndex + 1} من {alivePlayers.length}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">سري — هاتف واحد</span>
            <button
              type="button"
              onClick={handleResetSession}
              className="text-xs text-rose-300 hover:text-rose-200 underline"
            >
              إنهاء الجلسة
            </button>
          </div>
        </div>

        {seerVisionBanner ? (
          <div className="p-6 rounded-2xl fantasy-panel border-amber-500/45 text-center space-y-5">
            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center mx-auto">
              <RoleSigil roleId="seer" className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <div className="text-xs text-amber-400 font-semibold">نتيجة البصيرة الليلية</div>
              <h3 className="text-2xl font-display fantasy-gold-text">{seerVisionBanner.titleAr}</h3>
              <p className="text-sm text-slate-200 leading-relaxed">{seerVisionBanner.detailAr}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundFx.playTick();
                advanceTurnOrResolve(seerVisionBanner.nextState);
              }}
              className="w-full py-3 px-5 fantasy-cta font-bold rounded-xl text-sm transition-colors"
            >
              إخفاء النتيجة وتمرير الهاتف
            </button>
          </div>
        ) : !isCardRevealed ? (
          <div className="p-8 rounded-2xl fantasy-panel text-center space-y-5">
            <div className="w-36 aspect-[3/4] mx-auto rounded-xl overflow-hidden border border-amber-500/35 bg-[#080A0F]">
              <img
                src="/src/assets/images/card_back_crest_1797361351980.jpg"
                alt="ظهر بطاقة قلعة الذئاب"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex items-center justify-center gap-2">
              <PlayerCrestBadge avatarId={currentActor.avatarId} size="sm" />
              <h2 className="text-3xl font-display fantasy-gold-text">
                مرّر الهاتف إلى {currentActor.name}
              </h2>
            </div>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              {isFirstNight
                ? `تأكد أن ${currentActor.name} فقط ينظر للشاشة لمعرفة دوره وتنفيذ إجراء الليلة الأولى أو تخطيها.`
                : 'يمر الهاتف على جميع الأحياء ليلاً للحفاظ على سرية الأدوار. لا تنظر للشاشة إلا عند استلام دورك.'}
            </p>
            <button
              type="button"
              onClick={() => {
                soundFx.playTick();
                setIsCardRevealed(true);
              }}
              className="px-6 py-3 fantasy-cta font-bold rounded-xl text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Eye className="w-4 h-4" />
              <span>
                {isFirstNight
                  ? `أنا ${currentActor.name} — كشف الدور وبدء الليلة`
                  : `أنا ${currentActor.name} — متابعة الليل`}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Full Role & Mission Card on Round 1, compact reminder with mission on Round 2+ */}
            {isFirstNight && roleDef ? (
              <div className="p-5 rounded-2xl fantasy-panel border-amber-500/35 space-y-4">
                <div className="text-xs font-semibold text-amber-400">
                  تم توزيع دورك — هويتك السرية ومهمتك في القلعة
                </div>
                <div className="flex items-center gap-4 pb-3 border-b border-amber-500/15">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                      roleDef.faction === 'wolves'
                        ? 'bg-rose-950/70 text-rose-400 border border-rose-500/30'
                        : roleDef.faction === 'independent'
                          ? 'bg-indigo-950/70 text-indigo-300 border border-indigo-400/30'
                          : 'bg-amber-950/60 text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    <RoleSigil roleId={view.viewerRole} className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">{FACTION_LABELS_AR[roleDef.faction]}</div>
                    <h3 className="text-2xl font-display text-[#F1EDE4]">{roleDef.nameAr}</h3>
                    <p className="text-xs text-slate-300">{roleDef.summaryAr}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[#0B0D12] border border-white/10">
                    <div className="text-amber-400 font-semibold mb-1">مهمتك وقدرتك</div>
                    <p className="text-slate-200 leading-relaxed">{roleDef.abilityAr}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-[#0B0D12] border border-white/10">
                    <div className="text-amber-400 font-semibold mb-1">هدف الفوز</div>
                    <p className="text-slate-200 leading-relaxed">{roleDef.winConditionAr}</p>
                  </div>
                </div>

                {fellowWolves.length > 0 && (
                  <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs">
                    <span className="text-rose-300 font-semibold ml-1.5">رفاقك الذئاب:</span>
                    <span className="text-rose-100">
                      {fellowWolves.map((w) => w.name).join('، ')}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#141923] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <RoleSigil roleId={view.viewerRole} className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <div className="text-xs text-slate-400">هويتك السرية ومهمتك</div>
                      <div className="text-lg font-display text-amber-400">
                        {roleDef?.nameAr}
                      </div>
                    </div>
                  </div>
                  {view.viewerLoverPartnerId && (
                    <div className="text-xs text-rose-300">
                      شريك الميثاق:{' '}
                      {view.players.find((p) => p.id === view.viewerLoverPartnerId)?.name}
                    </div>
                  )}
                </div>
                {roleDef && (
                  <div className="text-xs text-slate-300 leading-relaxed border-t border-white/10 pt-2">
                    <strong className="text-amber-400 ml-1">مهمتك:</strong>
                    <span>{roleDef.abilityAr}</span>
                  </div>
                )}
              </div>
            )}

            {/* Secret clues log (e.g. Seer, Medium, Little Girl, Cupid) */}
            {view.viewerSecretLogs.length > 0 && (
              <div className="p-4 rounded-xl bg-[#0B0D12] border border-amber-500/25 space-y-2">
                <div className="text-xs font-semibold text-amber-400">سجل معلوماتك السرية</div>
                {view.viewerSecretLogs.slice(0, 3).map((clue) => (
                  <div key={clue.id} className="text-xs text-slate-300 leading-relaxed">
                    <strong className="text-slate-100">{clue.titleAr}:</strong> {clue.detailAr}
                  </div>
                ))}
              </div>
            )}

            <NightActionPanel
              round={gameState.round}
              viewerId={currentActor.id}
              viewerRole={view.viewerRole!}
              viewerIsAlive={view.viewerIsAlive}
              lastProtectedTargetId={view.viewerLastProtectedTargetId}
              witchHealUsed={view.viewerWitchHealUsed}
              witchPoisonUsed={view.viewerWitchPoisonUsed}
              wolfPreviewTargetIdForWitch={view.wolfPreviewTargetIdForWitch}
              wolfTeammateVotes={view.wolfTeammateVotes}
              players={view.players}
              hasSubmitted={false}
              onSubmit={handleSubmitNight}
            />
          </div>
        )}
      </div>
    );
  }

  // HUNTER REVENGE SUB-STEP
  if (gameState.phase === 'hunter_revenge' && gameState.pendingHunterId) {
    const hunter = gameState.players.find((p) => p.id === gameState.pendingHunterId)!;
    const aliveTargets = gameState.players.filter((p) => p.isAlive);

    return (
      <div className="max-w-xl mx-auto px-4 py-10 space-y-6">
        <div className="p-6 rounded-2xl bg-[#141923] border border-rose-500/40 text-center space-y-5">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h2 className="text-3xl font-display text-[#F1EDE4]">
            الطلقة الأخيرة للصياد ({hunter.name})
          </h2>
          <p className="text-sm text-slate-300">
            سقط الصياد! يختار {hunter.name} هدفاً واحداً لإطلاق رصاصته الأخيرة قبل متابعة القلعة.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {aliveTargets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  const next = cloneState(gameState);
                  resolveHunterShot(next, hunter.id, t.id);
                  setGameState(next);
                  soundFx.playDawnChime();
                }}
                className="p-3 rounded-lg bg-[#0B0D12] border border-white/15 hover:border-rose-400 text-sm font-semibold text-[#F1EDE4] transition-colors"
              >
                {t.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // DAY ANNOUNCE & DISCUSSION
  if (gameState.phase === 'day_announce' || gameState.phase === 'day_discuss') {
    const alivePlayers = gameState.players.filter((p) => p.isAlive);
    const voteBreakdown = gameState.lastVoteBreakdown ?? [];

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="p-6 rounded-2xl fantasy-panel border-amber-500/30 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Sun className="w-7 h-7 text-amber-400" />
              <div>
                <h2 className="text-2xl sm:text-3xl font-display fantasy-gold-text">
                  نهار اليوم {gameState.round}
                </h2>
                <p className="text-xs text-slate-300">
                  الأحياء الباقون: {alivePlayers.length} من {gameState.players.length}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {gameState.phase === 'day_discuss' && (
                <>
                  <div className="px-4 py-2 rounded-lg fantasy-inset font-mono-num text-lg text-amber-400 flex items-center gap-2">
                    <Clock className="w-4 h-4" />
                    <span>
                      {String(Math.floor(discussionSecondsLeft / 60)).padStart(2, '0')}:
                      {String(discussionSecondsLeft % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDiscussionPaused((v) => !v)}
                    className="px-3 py-2 text-xs font-semibold fantasy-inset rounded-lg text-slate-200"
                  >
                    {discussionPaused ? 'استئناف' : 'إيقاف مؤقت'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleResetSession}
                className="px-3 py-2 text-xs font-semibold fantasy-inset rounded-lg text-rose-300 hover:text-rose-200"
              >
                إنهاء الجلسة
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl fantasy-inset">
            {gameState.lastNightDeaths.length === 0 ? (
              <p className="text-sm text-emerald-300">
                أشرقت الشمس بسلام؛ لم تُفقد أي روح خلال الليلة الماضية.
              </p>
            ) : (
              <div className="space-y-1">
                <div className="text-xs text-rose-400 font-semibold">ضحايا الليلة الماضية:</div>
                <p className="text-sm text-rose-200">
                  {gameState.lastNightDeaths.map((d) => d.playerName).join('، ')}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            {gameState.phase === 'day_announce' ? (
              <button
                type="button"
                onClick={() => {
                  const next = cloneState(gameState);
                  beginDiscussionPhase(next);
                  setGameState(next);
                  setDiscussionSecondsLeft(next.settings.dayDurationSec);
                  setDiscussionPaused(false);
                  soundFx.playTick();
                }}
                className="px-6 py-3 fantasy-cta font-bold rounded-xl text-sm transition-colors"
              >
                بدء نقاش القلعة
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const next = cloneState(gameState);
                  beginVotingPhase(next);
                  setGameState(next);
                  setTurnIndex(0);
                  setIsCardRevealed(false);
                  soundFx.playTick();
                }}
                className="inline-flex items-center gap-2 px-6 py-3 fantasy-cta font-bold rounded-xl text-sm transition-colors"
              >
                <Vote className="w-4 h-4" />
                <span>الانتقال إلى مرحلة التصويت</span>
              </button>
            )}
          </div>
        </div>

        {/* Last Vote Breakdown */}
        {voteBreakdown.length > 0 && (
          <div className="p-5 rounded-2xl fantasy-panel space-y-3">
            <h3 className="text-base font-display text-[#F1EDE4]">تفاصيل التصويت الأخير</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {voteBreakdown.map((entry) => (
                <div
                  key={entry.voterId}
                  className="px-3 py-2 rounded-lg fantasy-inset flex items-center justify-between gap-2"
                >
                  <span className="text-slate-200 font-semibold truncate">{entry.voterName}</span>
                  <span className="text-amber-400 shrink-0">
                    ← {entry.targetName}
                    {entry.weight > 1 ? ` (×${entry.weight})` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Players Status Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {gameState.players.map((p) => (
            <div
              key={p.id}
              className={`p-3.5 rounded-xl border flex items-center gap-3 ${
                p.isAlive
                  ? 'fantasy-panel'
                  : 'fantasy-inset border-rose-900/30 opacity-60'
              }`}
            >
              <PlayerCrestBadge avatarId={p.avatarId} size="sm" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#F1EDE4] truncate">{p.name}</div>
                <div className={`text-[11px] ${p.isAlive ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {p.isAlive ? 'على قيد الحياة' : 'مُقصى'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // VOTING PHASE (Pass-and-play per alive player or direct vote casting)
  if (gameState.phase === 'voting') {
    const alivePlayers = gameState.players.filter((p) => p.isAlive);
    const currentVoter = alivePlayers[turnIndex] ?? alivePlayers[0];

    const castVote = (targetId: string | 'skip') => {
      const next = cloneState(gameState);
      submitDayVote(next, currentVoter.id, targetId);
      soundFx.playTick();

      if (turnIndex + 1 < alivePlayers.length) {
        setTurnIndex(turnIndex + 1);
        setIsCardRevealed(false);
        setGameState(next);
      } else {
        resolveVotingPhase(next);
        setTurnIndex(0);
        setIsCardRevealed(false);
        setGameState(next);
        if (next.phase === 'night') soundFx.playNightBell();
      }
    };

    return (
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center justify-between border-b border-amber-500/20 pb-4">
          <div className="flex items-center gap-2">
            <Vote className="w-5 h-5 text-amber-400" />
            <span className="text-sm font-semibold text-[#F1EDE4]">
              تصويت اليوم {gameState.round} · {turnIndex + 1} من {alivePlayers.length}
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetSession}
            className="text-xs text-rose-300 hover:text-rose-200 underline"
          >
            إنهاء الجلسة
          </button>
        </div>

        {!isCardRevealed ? (
          <div className="p-8 rounded-2xl fantasy-panel text-center space-y-5">
            <PlayerCrestBadge avatarId={currentVoter.avatarId} size="lg" />
            <h2 className="text-3xl font-display fantasy-gold-text">
              دور التصويت: {currentVoter.name}
            </h2>
            <p className="text-sm text-slate-400">
              مرّر الهاتف إلى {currentVoter.name} ليُسجل صوته بسرية.
            </p>
            <button
              type="button"
              onClick={() => {
                soundFx.playTick();
                setIsCardRevealed(true);
              }}
              className="px-6 py-3 fantasy-cta font-bold rounded-xl text-sm transition-colors"
            >
              أنا {currentVoter.name} — افتح ورقة التصويت
            </button>
          </div>
        ) : (
          <div className="p-6 rounded-2xl fantasy-panel space-y-5">
            <div>
              <h3 className="text-2xl font-display text-[#F1EDE4]">
                اختر المشتبه به لإقصائه
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {currentVoter.role === 'mayor'
                  ? 'صفتك عمدة القلعة تمنح صوتك وزناً مضاعفاً (×2) تلقائياً!'
                  : 'اختر لاعباً للتصويت ضده أو اختر الامتناع عن التصويت.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {alivePlayers
                .filter((p) => p.id !== currentVoter.id)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => castVote(p.id)}
                    className="p-3 rounded-lg fantasy-inset hover:border-amber-500 text-sm font-semibold text-[#F1EDE4] transition-colors flex items-center gap-2"
                  >
                    <Flame className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="truncate">{p.name}</span>
                  </button>
                ))}
            </div>

            <button
              type="button"
              onClick={() => castVote('skip')}
              className="w-full py-2.5 px-4 fantasy-inset hover:bg-[#1B2230] rounded-lg text-sm font-semibold text-slate-300 transition-colors"
            >
              الامتناع عن التصويت هذه الجولة
            </button>
          </div>
        )}
      </div>
    );
  }

  return null;
}
