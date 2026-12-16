import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Link2,
  Lock,
  LogOut,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  Sun,
  UserX,
  Users,
  Volume2,
  VolumeX,
  Vote,
} from 'lucide-react';
import { useVoiceChat } from '../hooks/useVoiceChat';
import {
  getApiBaseUrl,
  getSavedCustomServerUrl,
  getShareBaseUrl,
  getWebSocketUrl,
  isNativeAndroidApp,
  setSavedCustomServerUrl,
} from '../lib/serverUrl';
import { soundFx } from '../lib/sound';
import { FACTION_LABELS_AR, ROLE_DEFINITIONS } from '../shared/roles';
import type {
  RoomDirectoryEntry,
  RoomSettings,
  SanitizedGameView,
  SanitizedPlayerSummary,
} from '../shared/types';
import type { NightActionPayload } from '../shared/engine';
import { NightActionPanel } from './NightActionPanel';
import { ResultsBoard } from './ResultsBoard';
import { PlayerCrestBadge, RoleSigil } from './RoleSigil';
import { RoomSettingsPanel } from './RoomSettingsPanel';

const EMPTY_PLAYERS: SanitizedPlayerSummary[] = [];

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  channel: 'public' | 'wolves';
  text: string;
  timestamp: number;
}

interface OnlineArenaProps {
  playerId: string;
  playerName: string;
  avatarId: string;
  firebaseUser: User | null;
  onRoomStatusChange?: (inRoom: boolean, leaveFn: () => void) => void;
  onExitHome: () => void;
  onMatchFinished?: (view: SanitizedGameView) => void;
}

const ACTIVE_ROOM_SESSION_KEY = 'wolf_castle_active_room_code';
const GUEST_TOKEN_SESSION_KEY = 'wolf_castle_guest_token';

export function OnlineArena({
  playerId,
  playerName,
  avatarId,
  firebaseUser,
  onRoomStatusChange,
  onExitHome,
  onMatchFinished,
}: OnlineArenaProps) {
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [gameView, setGameView] = useState<SanitizedGameView | null>(null);
  const [chats, setChats] = useState<ChatMessage[]>([]);
  const [openRooms, setOpenRooms] = useState<RoomDirectoryEntry[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [activePlayerId, setActivePlayerId] = useState<string>(playerId);

  // Create / Join inputs
  const [roomNameInput, setRoomNameInput] = useState('قلعة الليل');
  const [createIsPrivate, setCreateIsPrivate] = useState(false);
  const [createPasswordInput, setCreatePasswordInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [pendingPasswordRoomCode, setPendingPasswordRoomCode] = useState<string | null>(null);
  const [joinPasswordInput, setJoinPasswordInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Host privacy editor in lobby
  const [newLobbyPassword, setNewLobbyPassword] = useState('');

  // Active match UI controls
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [revealSecretCard, setRevealSecretCard] = useState(false);
  const [chatChannel, setChatChannel] = useState<'public' | 'wolves'>('public');
  const [chatText, setChatText] = useState('');
  const [unreadPublic, setUnreadPublic] = useState(0);
  const [unreadWolves, setUnreadWolves] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getSavedCustomServerUrl() || getApiBaseUrl());
  const [serverReconnectTick, setServerReconnectTick] = useState(0);
  const isNative = isNativeAndroidApp();

  const recordedFinishedRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const autoAttemptedRef = useRef(false);
  const seenChatIdsRef = useRef<Set<string>>(new Set());
  const chatInitializedRoomRef = useRef<string | null>(null);

  useEffect(() => {
    setActivePlayerId(playerId);
  }, [playerId]);

  const effectiveViewerId = gameView?.viewerId ?? activePlayerId;

  const voice = useVoiceChat({
    ws,
    roomId: gameView?.roomId ?? null,
    viewerId: effectiveViewerId,
    phase: gameView?.phase ?? null,
    players: gameView?.players ?? EMPTY_PLAYERS,
    canSpeak: gameView?.voicePermission.canSpeak ?? false,
    canHear: gameView?.voicePermission.canHear ?? false,
    wolfOnlyNightVoice: gameView?.voicePermission.wolfOnlyNightVoice ?? false,
  });

  const handleVoiceSignalRef = useRef(voice.handleIncomingSignal);
  handleVoiceSignalRef.current = voice.handleIncomingSignal;
  const handlePeerReadyRef = useRef(voice.handlePeerReady);
  handlePeerReadyRef.current = voice.handlePeerReady;
  const handleSpeakingSyncRef = useRef(voice.handleSpeakingSync);
  handleSpeakingSyncRef.current = voice.handleSpeakingSync;
  const stopMicrophoneRef = useRef(voice.stopMicrophone);
  stopMicrophoneRef.current = voice.stopMicrophone;

  const buildAuthPayload = useCallback(async () => {
    if (firebaseUser) {
      try {
        const idToken = await firebaseUser.getIdToken();
        return { idToken, playerId: firebaseUser.uid };
      } catch {
        return { playerId };
      }
    }
    const guestToken = sessionStorage.getItem(GUEST_TOKEN_SESSION_KEY) || '';
    return { playerId, guestToken };
  }, [firebaseUser, playerId]);

  const fetchRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch(
        `${getApiBaseUrl()}/api/rooms?playerId=${encodeURIComponent(effectiveViewerId)}`,
      );
      if (res.ok) {
        const data = (await res.json()) as { rooms: RoomDirectoryEntry[] };
        setOpenRooms(data.rooms || []);
      }
    } catch {
      // Ignore transient fetch failure
    } finally {
      setLoadingRooms(false);
    }
  }, [effectiveViewerId]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const sock = wsRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN) {
      setServerError('الاتصال بالخادم غير متاح حالياً.');
      return false;
    }
    sock.send(JSON.stringify(payload));
    return true;
  }, []);

  const handleJoinRoom = useCallback(
    async (code: string, roomPassword?: string) => {
      const clean = code.trim().toUpperCase();
      if (!clean) return;
      setServerError(null);
      const authFields = await buildAuthPayload();
      sendWs({
        type: 'room:join',
        ...authFields,
        roomCode: clean,
        playerName,
        avatarId,
        ...(roomPassword ? { roomPassword } : {}),
      });
    },
    [buildAuthPayload, sendWs, playerName, avatarId],
  );

  const handleLeaveRoom = useCallback(() => {
    sessionStorage.removeItem(ACTIVE_ROOM_SESSION_KEY);
    stopMicrophoneRef.current();
    sendWs({ type: 'room:leave' });
    setGameView(null);
    setChats([]);
    seenChatIdsRef.current.clear();
    chatInitializedRoomRef.current = null;
    setUnreadPublic(0);
    setUnreadWolves(0);
    setPendingPasswordRoomCode(null);
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    fetchRooms();
  }, [sendWs, fetchRooms]);

  const onRoomStatusChangeRef = useRef(onRoomStatusChange);
  onRoomStatusChangeRef.current = onRoomStatusChange;
  const isInRoom = Boolean(gameView);

  // Keep parent header "دخول الغرف" / "خروج" button synchronized
  useEffect(() => {
    onRoomStatusChangeRef.current?.(isInRoom, handleLeaveRoom);
  }, [isInRoom, handleLeaveRoom]);

  useEffect(() => {
    return () => {
      onRoomStatusChangeRef.current?.(false, () => {});
    };
  }, []);

  const fetchRoomsRef = useRef(fetchRooms);
  fetchRoomsRef.current = fetchRooms;
  const handleJoinRoomRef = useRef(handleJoinRoom);
  handleJoinRoomRef.current = handleJoinRoom;

  // WebSocket lifecycle with automatic reconnect + mobile keepalive
  useEffect(() => {
    let unmounted = false;
    let reconnectTimer: number | null = null;
    let keepaliveTimer: number | null = null;

    const connectSocket = () => {
      if (unmounted) return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
      const socketUrl = getWebSocketUrl();
      const socket = new WebSocket(socketUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (unmounted) {
          socket.close();
          return;
        }
        setConnected(true);
        setWs(socket);

        const urlCode = new URLSearchParams(window.location.search).get('room');
        const savedCode = sessionStorage.getItem(ACTIVE_ROOM_SESSION_KEY);
        const targetCode = (urlCode || savedCode || '').trim().toUpperCase();
        if (targetCode && !autoAttemptedRef.current) {
          autoAttemptedRef.current = true;
          setJoinCodeInput(targetCode);
          void handleJoinRoomRef.current(targetCode);
        }
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as Record<string, unknown>;
          if (msg.type === 'auth:session') {
            if (typeof msg.guestToken === 'string') {
              sessionStorage.setItem(GUEST_TOKEN_SESSION_KEY, msg.guestToken);
            }
            if (typeof msg.playerId === 'string') {
              setActivePlayerId(msg.playerId);
            }
          } else if (msg.type === 'state:sync') {
            const nextView = msg.state as SanitizedGameView;
            setGameView(nextView);
            setServerError(null);
            setPendingPasswordRoomCode(null);
            setJoinPasswordInput('');
            sessionStorage.setItem(ACTIVE_ROOM_SESSION_KEY, nextView.roomCode);
            if (window.location.search.includes('room=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          } else if (msg.type === 'chat:history') {
            setChats((msg.messages as ChatMessage[]) || []);
          } else if (msg.type === 'room:left' || msg.type === 'room:kicked') {
            sessionStorage.removeItem(ACTIVE_ROOM_SESSION_KEY);
            stopMicrophoneRef.current();
            setGameView(null);
            setChats([]);
            seenChatIdsRef.current.clear();
            chatInitializedRoomRef.current = null;
            setUnreadPublic(0);
            setUnreadWolves(0);
            if (msg.type === 'room:kicked') {
              setServerError(String(msg.message || 'تم إخراجك من الغرفة.'));
            }
            void fetchRoomsRef.current();
          } else if (msg.type === 'error') {
            const errCode = String(msg.code || '');
            if (errCode === 'PASSWORD_REQUIRED' || errCode === 'INVALID_PASSWORD') {
              setPendingPasswordRoomCode(String(msg.roomCode || joinCodeInput || '').toUpperCase());
            }
            if (errCode === 'ROOM_NOT_FOUND') {
              sessionStorage.removeItem(ACTIVE_ROOM_SESSION_KEY);
            }
            setServerError(String(msg.message || 'تعذر تنفيذ الطلب.'));
          } else if (msg.type === 'voice:peer_ready') {
            handlePeerReadyRef.current(String(msg.playerId || ''));
          } else if (msg.type === 'voice:speaking_sync') {
            handleSpeakingSyncRef.current(
              String(msg.playerId || ''),
              Boolean(msg.speaking),
            );
          } else if (msg.type === 'voice:signal') {
            handleVoiceSignalRef.current(
              String(msg.fromPlayerId || ''),
              (msg.signal as Record<string, unknown>) || {},
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        setConnected(false);
        setWs(null);
        wsRef.current = null;
        if (!unmounted) {
          autoAttemptedRef.current = false;
          reconnectTimer = window.setTimeout(connectSocket, 1800);
        }
      };
    };

    void fetchRoomsRef.current();
    connectSocket();

    keepaliveTimer = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);

    const handleVisibilityOrOnline = () => {
      if (unmounted || document.visibilityState !== 'visible') return;
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connectSocket();
      }
      void fetchRoomsRef.current();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);

    return () => {
      unmounted = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (keepaliveTimer !== null) window.clearInterval(keepaliveTimer);
      wsRef.current?.close();
    };
  }, [serverReconnectTick]);

  // Auto-refresh public rooms list while browsing lobby
  useEffect(() => {
    if (gameView) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchRoomsRef.current();
      }
    }, 8_000);
    return () => window.clearInterval(timer);
  }, [gameView]);

  // Countdown ticker synced with server phaseEndsAt
  useEffect(() => {
    if (!gameView?.phaseEndsAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((gameView.phaseEndsAt! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [gameView?.phaseEndsAt]);

  // Audio cues & match completion persistence
  useEffect(() => {
    if (!gameView) return;
    if (prevPhaseRef.current !== gameView.phase) {
      if (gameView.phase === 'lobby') {
        setRevealSecretCard(false);
      } else if (
        (prevPhaseRef.current === 'lobby' || prevPhaseRef.current === null) &&
        (gameView.phase === 'prep' || (gameView.phase === 'night' && gameView.round === 1))
      ) {
        setRevealSecretCard(true);
      }
      if (gameView.phase === 'night') soundFx.playNightBell();
      else if (gameView.phase === 'day_announce') soundFx.playDawnChime();
      else if (gameView.phase === 'results') soundFx.playVictory();
      prevPhaseRef.current = gameView.phase;
    }
    if (
      gameView.phase === 'results' &&
      gameView.result &&
      recordedFinishedRef.current !== `${gameView.roomId}_${gameView.round}`
    ) {
      recordedFinishedRef.current = `${gameView.roomId}_${gameView.round}`;
      onMatchFinished?.(gameView);
    }
  }, [gameView, onMatchFinished]);

  // Track unread chat counts & audio ping for new messages from other players
  useEffect(() => {
    const currentRoomId = gameView?.roomId ?? null;
    if (!currentRoomId) {
      chatInitializedRoomRef.current = null;
      seenChatIdsRef.current.clear();
      setUnreadPublic(0);
      setUnreadWolves(0);
      return;
    }

    if (chatInitializedRoomRef.current !== currentRoomId) {
      chatInitializedRoomRef.current = currentRoomId;
      seenChatIdsRef.current = new Set(chats.map((m) => m.id));
      setUnreadPublic(0);
      setUnreadWolves(0);
      return;
    }

    let addedPublic = 0;
    let addedWolves = 0;
    let shouldChime = false;
    const isLobby = gameView?.phase === 'lobby';

    for (const m of chats) {
      if (seenChatIdsRef.current.has(m.id)) continue;
      seenChatIdsRef.current.add(m.id);
      if (m.senderId !== effectiveViewerId) {
        shouldChime = true;
        if (!isLobby) {
          if (m.channel === 'wolves' && chatChannel !== 'wolves') {
            addedWolves += 1;
          } else if (m.channel === 'public' && chatChannel !== 'public') {
            addedPublic += 1;
          }
        }
      }
    }

    if (shouldChime) {
      soundFx.playTick();
    }
    if (addedPublic > 0) {
      setUnreadPublic((prev) => prev + addedPublic);
    }
    if (addedWolves > 0) {
      setUnreadWolves((prev) => prev + addedWolves);
    }
  }, [chats, chatChannel, gameView?.roomId, gameView?.phase, effectiveViewerId]);

  useEffect(() => {
    if (chatChannel === 'public') setUnreadPublic(0);
    else setUnreadWolves(0);
  }, [chatChannel]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const authFields = await buildAuthPayload();
    sendWs({
      type: 'room:create',
      ...authFields,
      playerName,
      avatarId,
      roomName: roomNameInput.trim() || 'قلعة الذئاب',
      isPrivate: createIsPrivate,
      roomPassword: createPasswordInput.trim(),
    });
  };

  // ROOM BROWSER / CREATE SCREEN
  if (!gameView) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
          <div>
            <h1 className="text-3xl font-display fantasy-gold-text">
              اللعب عبر الانترنت — الغرف المباشرة
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              أنشئ غرفة خاصة أو عامة وشارك الرابط مع أصدقائك، مع مزامنة لحظية وتواصل صوتي تلقائي الاستماع.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isNative && (
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="px-3 py-2 text-xs font-semibold fantasy-inset rounded-lg text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                عنوان الخادم
              </button>
            )}
            <button
              type="button"
              onClick={onExitHome}
              className="px-4 py-2 text-xs font-semibold fantasy-inset rounded-lg text-slate-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              العودة
            </button>
          </div>
        </div>
        <div className="fantasy-divider" />

        {isNative && (showServerConfig || !connected) && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const saved = setSavedCustomServerUrl(serverUrlInput);
              setServerUrlInput(saved || getApiBaseUrl());
              wsRef.current?.close();
              setServerReconnectTick((n) => n + 1);
              setShowServerConfig(false);
            }}
            className="p-4 rounded-xl fantasy-panel space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-amber-300">خادم الغرف المتصل حالياً</span>
              <span className={connected ? 'text-emerald-400' : 'text-rose-400'}>
                {connected ? 'متصل بالخادم' : 'جاري محاولة الاتصال...'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="url"
                dir="ltr"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://your-server-url.run.app"
                className="flex-1 min-w-52 fantasy-inset rounded-lg px-3 py-2 text-xs text-[#F1EDE4] focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="px-4 py-2 fantasy-cta font-bold rounded-lg text-xs whitespace-nowrap shrink-0"
              >
                حفظ وإعادة الاتصال
              </button>
            </div>
          </form>
        )}

        {serverError && (
          <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/40 text-sm text-rose-200">
            {serverError}
          </div>
        )}

        {/* Password Prompt when joining protected room */}
        {pendingPasswordRoomCode && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleJoinRoom(pendingPasswordRoomCode, joinPasswordInput);
            }}
            className="p-5 rounded-2xl fantasy-panel border-amber-500/45 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                <Lock className="w-4 h-4" />
                <span>الغرفة ({pendingPasswordRoomCode}) محمية بكلمة مرور</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingPasswordRoomCode(null);
                  setJoinPasswordInput('');
                }}
                className="text-xs text-slate-400 hover:text-white"
              >
                إلغاء
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="password"
                value={joinPasswordInput}
                onChange={(e) => setJoinPasswordInput(e.target.value)}
                placeholder="أدخل كلمة مرور الغرفة..."
                autoFocus
                className="flex-1 min-w-52 fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#F1EDE4] focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={!joinPasswordInput.trim()}
                className="px-5 py-2.5 fantasy-cta disabled:opacity-40 font-bold rounded-lg text-sm whitespace-nowrap shrink-0"
              >
                تأكيد والدخول
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Create Room */}
          <form
            onSubmit={handleCreateRoom}
            className="p-6 rounded-2xl fantasy-panel space-y-4"
          >
            <h2 className="text-2xl font-display fantasy-gold-text">إنشاء غرفة جديدة</h2>
            <p className="text-xs text-slate-400">
              بصفتك مالك الغرفة ستتحكم في إعدادات الأدوار وبدء المباراة وإدارة اللاعبين.
            </p>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">اسم الغرفة</label>
              <input
                type="text"
                value={roomNameInput}
                onChange={(e) => setRoomNameInput(e.target.value)}
                maxLength={50}
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#F1EDE4] focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">كلمة مرور الغرفة (اختياري)</label>
              <input
                type="password"
                value={createPasswordInput}
                onChange={(e) => setCreatePasswordInput(e.target.value)}
                placeholder="اتركه فارغاً لغرفة بدون كلمة مرور"
                maxLength={32}
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#F1EDE4] focus:outline-none focus:border-amber-500"
              />
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-lg fantasy-inset cursor-pointer">
              <span className="text-xs text-slate-300">
                غرفة خاصة (تُخفى من قائمة الغرف العامة وتُدخل بالرمز فقط)
              </span>
              <input
                type="checkbox"
                checked={createIsPrivate}
                onChange={(e) => setCreateIsPrivate(e.target.checked)}
                className="w-4 h-4 accent-amber-500 shrink-0"
              />
            </label>

            <button
              type="submit"
              disabled={!connected}
              className="w-full py-3 px-5 fantasy-cta disabled:opacity-40 font-bold rounded-xl text-sm transition-colors"
            >
              إنشاء الغرفة والدخول
            </button>
          </form>

          {/* Join by Code */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleJoinRoom(joinCodeInput);
            }}
            className="p-6 rounded-2xl fantasy-panel space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <h2 className="text-2xl font-display fantasy-gold-text">الانضمام برمز الغرفة</h2>
              <p className="text-xs text-slate-400">
                أدخل رمز الغرفة المكوّن من 5 أحرف أو أرقام للدخول مباشرة (أو استخدم رابط الدعوة).
              </p>
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">رمز الغرفة</label>
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="مثال: WC8K2"
                  maxLength={8}
                  className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm font-mono-num uppercase text-[#F1EDE4] focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={!connected || !joinCodeInput.trim()}
              className="w-full py-3 px-5 bg-[#1D2433] hover:bg-[#252F42] disabled:opacity-40 border border-amber-500/25 text-[#F1EDE4] font-bold rounded-xl text-sm transition-colors"
            >
              انضمام إلى الغرفة
            </button>
          </form>
        </div>

        {/* Open Rooms Directory */}
        <section className="p-6 rounded-2xl fantasy-panel space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-display text-[#F1EDE4]">الغرف المتاحة حالياً</h3>
            <button
              type="button"
              onClick={fetchRooms}
              className="inline-flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
              <span>تحديث القائمة</span>
            </button>
          </div>

          {openRooms.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">
              لا توجد غرف عامة مفتوحة حالياً. يمكنك إنشاء غرفة جديدة ودعوة أصدقائك.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {openRooms.map((room) => {
                const canEnter = room.status === 'waiting' || Boolean(room.isViewerMember);
                return (
                  <div
                    key={room.roomId}
                    className="p-4 rounded-xl fantasy-inset flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-[#F1EDE4]">
                        {room.hasPassword && (
                          <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-label="محمية بكلمة مرور" />
                        )}
                        <span className="truncate">{room.roomName}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 truncate">
                        المالك: {room.hostName} · {room.playerCount} لاعبين ·{' '}
                        <span className="font-mono-num text-amber-400">{room.roomCode}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canEnter}
                      onClick={() => void handleJoinRoom(room.roomCode)}
                      className="px-3.5 py-1.5 fantasy-cta disabled:opacity-40 font-bold rounded-lg text-xs shrink-0 transition-colors whitespace-nowrap"
                    >
                      {room.isViewerMember && room.status !== 'waiting'
                        ? 'عودة للمباراة'
                        : room.status === 'waiting'
                          ? 'دخول'
                          : 'جارية'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  const viewer = gameView.players.find((p) => p.id === effectiveViewerId);
  const isHost = Boolean(viewer?.isHost);
  const roleDef = gameView.viewerRole ? ROLE_DEFINITIONS[gameView.viewerRole] : null;
  const isWolfTeam =
    gameView.viewerRole === 'werewolf' || gameView.viewerRole === 'white_wolf';
  const fellowWolves = isWolfTeam
    ? gameView.players.filter(
        (p) =>
          p.id !== effectiveViewerId &&
          (p.visibleRole === 'werewolf' || p.visibleRole === 'white_wolf'),
      )
    : [];
  const loverPartner = gameView.viewerLoverPartnerId
    ? gameView.players.find((p) => p.id === gameView.viewerLoverPartnerId) ?? null
    : null;

  const copyCode = () => {
    navigator.clipboard?.writeText(gameView.roomCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyInviteLink = () => {
    const inviteUrl = `${getShareBaseUrl()}/?room=${gameView.roomCode}`;
    navigator.clipboard?.writeText(inviteUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const renderVoiceButton = () => {
    if (!voice.micOpened) {
      return (
        <button
          type="button"
          onClick={() => void voice.openMicrophone()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-xs font-semibold text-slate-200 hover:border-amber-500 transition-colors whitespace-nowrap shrink-0"
        >
          <MicOff className="w-4 h-4 text-slate-400" />
          <span>فتح المايك (تسمع الآن)</span>
        </button>
      );
    }

    const restricted = !gameView.voicePermission.canSpeak;
    const activeSpeaking = !restricted && !voice.userMuted && voice.isLocalSpeaking;

    return (
      <button
        type="button"
        disabled={restricted}
        onClick={() => void voice.toggleMicrophone()}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
          restricted || voice.userMuted
            ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            : activeSpeaking
              ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200'
              : 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
        }`}
      >
        {restricted || voice.userMuted ? (
          <MicOff className="w-4 h-4 text-rose-400" />
        ) : (
          <Mic className="w-4 h-4 text-emerald-400" />
        )}
        <span>
          {restricted
            ? viewer?.isServerMuted
              ? 'مكتوم من المالك'
              : 'مقيد بالمرحلة'
            : voice.userMuted
              ? 'المايك مكتوم'
              : 'المايك مفتوح'}
        </span>
      </button>
    );
  };

  // RESULTS SCREEN
  if (gameView.phase === 'results' && gameView.result) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <ResultsBoard
          result={gameView.result}
          players={gameView.players.map((p) => ({
            id: p.id,
            name: p.name,
            avatarId: p.avatarId,
            isAlive: p.isAlive,
            role: p.visibleRole,
            deathRound: p.deathRound,
            deathCause: p.deathCause,
          }))}
          publicEvents={gameView.publicEvents}
          personalClues={gameView.viewerSecretLogs}
          canReset={isHost}
          onPlayAgain={() => sendWs({ type: 'room:reset_lobby' })}
          onExitHome={() => {
            handleLeaveRoom();
            onExitHome();
          }}
        />
      </div>
    );
  }

  // WAITING LOBBY
  if (gameView.phase === 'lobby') {
    const allReady =
      gameView.players.length >= 4 &&
      gameView.players.every((p) => p.isHost || p.isReady);

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Room Header */}
        <div className="p-5 sm:p-6 rounded-2xl fantasy-panel flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <span>غرفة انتظار</span>
              <span>·</span>
              <span className="font-mono-num">{gameView.players.length} مشارك</span>
              {gameView.isPrivate && (
                <>
                  <span>·</span>
                  <span className="text-amber-400">خاصة</span>
                </>
              )}
              {gameView.hasPassword && (
                <>
                  <span>·</span>
                  <span className="text-amber-400">محمية</span>
                </>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-display fantasy-gold-text">
              {gameView.roomName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-2 px-3.5 py-2 fantasy-inset border-amber-500/35 rounded-lg text-sm font-mono-num text-amber-400 hover:border-amber-400 transition-colors whitespace-nowrap shrink-0"
              title="نسخ رمز الغرفة"
            >
              <span>{gameView.roomCode}</span>
              {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 fantasy-inset rounded-lg text-xs font-semibold text-slate-200 hover:border-amber-500 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Link2 className="w-4 h-4 text-amber-400" />}
              <span>{copiedLink ? 'تم النسخ' : 'رابط الدعوة'}</span>
            </button>

            {renderVoiceButton()}

            {voice.audioPlaybackBlocked && (
              <button
                type="button"
                onClick={voice.unlockRemoteAudio}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 fantasy-cta rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-4 h-4" />
                <span>تشغيل الصوت</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 fantasy-inset rounded-lg text-xs font-semibold text-slate-300 hover:text-rose-300 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {serverError && (
          <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
            {serverError}
          </div>
        )}
        {voice.micError && (
          <div className="p-3.5 rounded-lg bg-amber-950/40 border border-amber-500/35 text-xs text-amber-200">
            {voice.micError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Players List */}
          <div className="lg:col-span-2 p-5 rounded-2xl fantasy-panel space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-display text-[#F1EDE4] flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-400" />
                <span>قائمة اللاعبين ({gameView.players.length})</span>
              </h2>
              {isHost && (
                <button
                  type="button"
                  onClick={() => setShowSettingsDrawer((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0"
                >
                  <Settings className="w-4 h-4" />
                  <span>{showSettingsDrawer ? 'إغلاق الإعدادات' : 'إعدادات المباراة والأدوار'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {gameView.players.map((p) => {
                const speakingNow = voice.isPlayerSpeaking(p);
                const locallyMuted = Boolean(voice.locallyMutedIds[p.id]);
                return (
                  <div
                    key={p.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                      speakingNow
                        ? 'bg-emerald-950/20 border-emerald-500/50'
                        : 'fantasy-inset'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerCrestBadge avatarId={p.avatarId} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-bold text-[#F1EDE4]">
                          <span className="truncate">
                            {p.name} {p.id === effectiveViewerId ? '(أنت)' : ''}
                          </span>
                          {speakingNow ? (
                            <Mic
                              className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                              aria-label="يتحدث الآن"
                            />
                          ) : p.isServerMuted || p.isMutedInVoice ? (
                            <MicOff
                              className={`w-3.5 h-3.5 shrink-0 ${
                                p.isServerMuted ? 'text-rose-400' : 'text-slate-500'
                              }`}
                              aria-label="المايك مكتوم"
                            />
                          ) : (
                            <Mic className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-label="المايك مفتوح" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.isHost ? 'مالك الغرفة' : p.isReady ? 'مستعد للعب' : 'في الانتظار'}
                          {speakingNow ? ' · يتحدث' : p.isServerMuted ? ' · مكتوم إدارياً' : ''}
                          {locallyMuted ? ' · مكتوم لديك' : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.id !== effectiveViewerId && (
                        <button
                          type="button"
                          onClick={() => voice.toggleLocalMutePeer(p.id)}
                          title={locallyMuted ? 'إلغاء كتمه لدي' : 'كتمه لدي فقط'}
                          aria-label={locallyMuted ? 'إلغاء كتمه لدي' : 'كتمه لدي فقط'}
                          className={`p-1.5 rounded-md border transition-colors ${
                            locallyMuted
                              ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                              : 'bg-[#141923] border-white/10 text-slate-300 hover:text-amber-400'
                          }`}
                        >
                          {locallyMuted ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      {isHost && p.id !== effectiveViewerId && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              sendWs({
                                type: 'room:server_mute',
                                targetId: p.id,
                                muted: !p.isServerMuted,
                              })
                            }
                            title={p.isServerMuted ? 'فك الكتم الإداري للجميع' : 'كتم إداري للجميع'}
                            aria-label={p.isServerMuted ? 'فك الكتم الإداري للجميع' : 'كتم إداري للجميع'}
                            className={`p-1.5 rounded-md border transition-colors ${
                              p.isServerMuted
                                ? 'bg-rose-950/50 border-rose-500/50 text-rose-300'
                                : 'bg-[#141923] border-white/10 text-slate-300 hover:text-rose-400'
                            }`}
                          >
                            {p.isServerMuted ? (
                              <Mic className="w-3.5 h-3.5" />
                            ) : (
                              <MicOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendWs({ type: 'room:transfer_host', targetId: p.id })
                            }
                            title="نقل ملكية الغرفة"
                            className="p-1.5 rounded-md bg-[#141923] border border-white/10 text-slate-300 hover:text-amber-400 transition-colors"
                          >
                            <Crown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => sendWs({ type: 'room:kick', targetId: p.id })}
                            title="إخراج اللاعب من الغرفة"
                            className="p-1.5 rounded-md bg-[#141923] border border-white/10 text-slate-300 hover:text-rose-400 transition-colors"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <span
                        className={`text-xs font-semibold ${
                          p.isHost || p.isReady ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {p.isHost ? 'المالك' : p.isReady ? 'جاهز' : 'انتظار'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Host Action vs Member Ready Button */}
            <div className="pt-3 border-t border-amber-500/15 flex flex-wrap items-center justify-between gap-3">
              {isHost ? (
                <>
                  <p className="text-xs text-slate-400">
                    {gameView.players.length < 4
                      ? 'يتطلب بدء المباراة وجود 4 لاعبين على الأقل.'
                      : allReady
                        ? 'الجميع مستعدون! يمكنك تفعيل الأدوار وبدء المباراة الآن.'
                        : 'بانتظار تأكيد استعداد جميع اللاعبين.'}
                  </p>
                  <button
                    type="button"
                    disabled={!allReady}
                    onClick={() => sendWs({ type: 'room:start' })}
                    className="px-6 py-2.5 fantasy-cta disabled:opacity-40 font-bold rounded-xl text-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    تفعيل الأدوار وبدء اللعب
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs text-slate-400">
                    تُفعل الأدوار وتبدأ المباراة بقرار من مالك الغرفة.
                  </p>
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'room:ready', ready: !viewer?.isReady })}
                    className={`px-6 py-2.5 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                      viewer?.isReady
                        ? 'fantasy-inset text-slate-200'
                        : 'fantasy-cta'
                    }`}
                  >
                    {viewer?.isReady ? 'إلغاء الاستعداد' : 'أنا مستعد'}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Lobby Chat */}
          <div className="p-5 rounded-2xl fantasy-panel flex flex-col h-96">
            <h3 className="text-lg font-display text-[#F1EDE4] mb-3">دردشة الغرفة</h3>
            <div className="flex-1 overflow-y-auto space-y-2 pl-1">
              {chats.map((m) => (
                <div key={m.id} className="text-xs leading-relaxed">
                  <span className="text-amber-400 font-semibold ml-1.5">{m.senderName}:</span>
                  <span className="text-slate-200">{m.text}</span>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                sendWs({ type: 'chat:send', channel: 'public', text: chatText });
                setChatText('');
              }}
              className="pt-3 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="اكتب رسالة..."
                className="flex-1 fantasy-inset rounded-lg px-3 py-2 text-xs text-[#F1EDE4]"
              />
              <button
                type="submit"
                className="p-2 fantasy-cta rounded-lg"
                aria-label="إرسال"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Settings Panel (Host editable, Member read-only) */}
        {(showSettingsDrawer || !isHost) && (
          <div className="p-6 rounded-2xl fantasy-panel space-y-6">
            {isHost && (
              <div className="pb-5 border-b border-amber-500/15 grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <label className="flex items-center justify-between gap-3 p-3.5 fantasy-inset rounded-lg cursor-pointer">
                  <div>
                    <span className="block text-sm font-semibold text-[#F1EDE4]">
                      غرفة خاصة (مخفية من القائمة)
                    </span>
                    <span className="block text-xs text-slate-400">
                      لا تظهر للغرباء في دليل الغرف، والدخول بالرمز أو الرابط فقط.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={gameView.isPrivate}
                    onChange={(e) =>
                      sendWs({ type: 'room:update_privacy', isPrivate: e.target.checked })
                    }
                    className="w-4 h-4 accent-amber-500"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={newLobbyPassword}
                    onChange={(e) => setNewLobbyPassword(e.target.value)}
                    placeholder={
                      gameView.hasPassword
                        ? 'كلمة مرور جديدة (أو اتركه واضغط إزالة)'
                        : 'تعيين كلمة مرور للغرفة...'
                    }
                    className="flex-1 fantasy-inset rounded-lg px-3 py-2.5 text-xs text-[#F1EDE4]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      sendWs({ type: 'room:update_privacy', roomPassword: newLobbyPassword });
                      setNewLobbyPassword('');
                    }}
                    className="px-3.5 py-2.5 fantasy-cta font-bold rounded-lg text-xs whitespace-nowrap shrink-0"
                  >
                    {newLobbyPassword.trim() ? 'حفظ' : gameView.hasPassword ? 'إزالة القفل' : 'تطبيق'}
                  </button>
                </div>
              </div>
            )}

            <RoomSettingsPanel
              settings={gameView.settings}
              playerCount={gameView.players.length}
              readOnly={!isHost}
              onChange={(nextSettings: RoomSettings) =>
                sendWs({ type: 'room:update_settings', settings: nextSettings })
              }
            />
          </div>
        )}
      </div>
    );
  }

  // ACTIVE ONLINE MATCH VIEW
  const phaseLabelAr =
    gameView.phase === 'prep'
      ? 'التحضير وكشف الدور'
      : gameView.phase === 'night'
        ? `الليلة ${gameView.round}`
        : gameView.phase === 'day_announce'
          ? `فجر اليوم ${gameView.round}`
          : gameView.phase === 'day_discuss'
            ? `نقاش اليوم ${gameView.round}`
            : gameView.phase === 'voting'
              ? `تصويت اليوم ${gameView.round}`
              : 'طلقة الصياد الأخيرة';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Phase & Voice Status Bar */}
      <div className="p-4 sm:p-5 rounded-2xl fantasy-panel flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {gameView.phase === 'night' ? (
            <Moon className="w-6 h-6 text-indigo-300" />
          ) : (
            <Sun className="w-6 h-6 text-amber-400" />
          )}
          <div>
            <div className="text-xs text-slate-400">
              {gameView.roomName} · الأحياء: {gameView.aliveCount}/{gameView.players.length}
              {gameView.phase === 'night' && gameView.nightTotalCount > 0 && (
                <>
                  {' '}
                  · قرارات الليل: {gameView.nightSubmittedCount}/{gameView.nightTotalCount}
                </>
              )}
            </div>
            <h1 className="text-2xl font-display fantasy-gold-text">{phaseLabelAr}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {secondsLeft !== null && (
            <div className="px-3.5 py-2 rounded-lg fantasy-inset font-mono-num text-base text-amber-400 flex items-center gap-2">
              <Clock className="w-4 h-4" />
              <span>{secondsLeft}ث</span>
            </div>
          )}

          {renderVoiceButton()}

          {voice.audioPlaybackBlocked && (
            <button
              type="button"
              onClick={voice.unlockRemoteAudio}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 fantasy-cta rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Volume2 className="w-4 h-4" />
              <span>تشغيل الصوت</span>
            </button>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => sendWs({ type: 'room:next_phase' })}
              className="px-4 py-2 bg-[#1D2433] hover:bg-[#283247] border border-amber-500/25 rounded-lg text-xs font-semibold text-[#F1EDE4] whitespace-nowrap shrink-0"
            >
              تخطي للمرحلة التالية
            </button>
          )}
        </div>
      </div>

      {serverError && (
        <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
          {serverError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Arena (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Collapsible Secret Identity & Mission Card */}
          <div className="p-5 rounded-2xl fantasy-panel border-amber-500/35 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-amber-400">
                  {gameView.phase === 'prep' || (gameView.round === 1 && gameView.phase === 'night')
                    ? 'تم توزيع الأدوار — دورك السري ومهمتك في القلعة'
                    : 'بطاقة دورك السري ومهمتك (مرئية لك وحدك)'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRevealSecretCard((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg fantasy-inset text-xs font-semibold text-slate-200 hover:border-amber-500 transition-colors whitespace-nowrap shrink-0"
              >
                {revealSecretCard ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{revealSecretCard ? 'إخفاء البطاقة' : 'كشف الدور والمهمة'}</span>
              </button>
            </div>

            {!revealSecretCard ? (
              <div className="pt-3 border-t border-amber-500/15 flex items-center gap-4">
                <div className="w-16 aspect-[3/4] rounded-lg overflow-hidden border border-amber-500/35 bg-[#080A0F] shrink-0">
                  <img
                    src="/src/assets/images/card_back_crest_1797361351980.jpg"
                    alt="ختم بطاقة قلعة الذئاب"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="text-xs text-slate-300 leading-relaxed">
                  البطاقة محجوبة للحفاظ على سرية هويتك أمام من حولك. اضغط «كشف الدور والمهمة» عند الحاجة لمراجعة دورك ومهمتك وهدف الفوز.
                </div>
              </div>
            ) : roleDef ? (
              <div className="pt-3 border-t border-amber-500/15 space-y-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                      roleDef.faction === 'wolves'
                        ? 'bg-rose-950/70 text-rose-400 border border-rose-500/30'
                        : roleDef.faction === 'independent'
                          ? 'bg-indigo-950/70 text-indigo-300 border border-indigo-400/30'
                          : 'bg-amber-950/60 text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    <RoleSigil roleId={gameView.viewerRole} className="w-6 h-6" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-xs text-slate-400">
                      {FACTION_LABELS_AR[roleDef.faction]} ·{' '}
                      {gameView.viewerIsAlive ? 'حي' : 'مُقصى'}
                    </div>
                    <div className="text-xl font-display text-[#F1EDE4]">{roleDef.nameAr}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">{roleDef.summaryAr}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg fantasy-inset border-amber-500/20">
                    <div className="text-amber-400 font-semibold mb-1">مهمتك وقدرتك</div>
                    <p className="text-slate-200 leading-relaxed">{roleDef.abilityAr}</p>
                  </div>
                  <div className="p-3 rounded-lg fantasy-inset border-amber-500/20">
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

                {loverPartner && (
                  <div className="p-3 rounded-lg bg-rose-950/25 border border-rose-400/30 text-xs">
                    <span className="text-rose-300 font-semibold ml-1.5">شريك الميثاق:</span>
                    <span className="text-rose-100">
                      {loverPartner.name} — تبقون على قيد الحياة معاً أو تسقطان معاً.
                    </span>
                  </div>
                )}
              </div>
            ) : null}

            {gameView.viewerSecretLogs.length > 0 && (
              <div className="pt-2 space-y-1.5">
                {gameView.viewerSecretLogs.slice(0, 3).map((clue) => (
                  <div
                    key={clue.id}
                    className="p-2.5 rounded-lg fantasy-inset text-xs text-slate-300"
                  >
                    <strong className="text-amber-400 ml-1">{clue.titleAr}:</strong>
                    <span>{clue.detailAr}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Phase Action Center */}
          {gameView.phase === 'prep' && (
            <div className="p-6 rounded-2xl fantasy-panel border-amber-500/35 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-display fantasy-gold-text">
                    مرحلة التحضير وكشف الأدوار
                  </h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    اطّلع على بطاقة دورك السري ومهمتك وهدف الفوز في الأعلى قبل حلول الظلام وبداية الليلة الأولى.
                  </p>
                </div>
                {secondsLeft !== null && (
                  <div className="px-3.5 py-2 rounded-lg fantasy-inset font-mono-num text-sm text-amber-300">
                    يبدأ الليل خلال {secondsLeft}ث
                  </div>
                )}
              </div>
              {isHost && (
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'room:next_phase' })}
                  className="px-4 py-2.5 fantasy-cta font-bold rounded-xl text-xs whitespace-nowrap shrink-0"
                >
                  بدء الليلة الأولى الآن
                </button>
              )}
            </div>
          )}

          {gameView.phase === 'night' && gameView.viewerRole && (
            <NightActionPanel
              round={gameView.round}
              viewerId={effectiveViewerId}
              viewerRole={gameView.viewerRole}
              viewerIsAlive={gameView.viewerIsAlive}
              lastProtectedTargetId={gameView.viewerLastProtectedTargetId}
              witchHealUsed={gameView.viewerWitchHealUsed}
              witchPoisonUsed={gameView.viewerWitchPoisonUsed}
              wolfPreviewTargetIdForWitch={gameView.wolfPreviewTargetIdForWitch}
              wolfTeammateVotes={gameView.wolfTeammateVotes}
              players={gameView.players}
              hasSubmitted={gameView.viewerHasSubmittedNightAction}
              onSubmit={(action: NightActionPayload) =>
                sendWs({ type: 'game:night_action', action })
              }
            />
          )}

          {gameView.phase === 'hunter_revenge' && (
            <div className="p-6 rounded-2xl fantasy-panel border-rose-500/40 space-y-4">
              <div className="flex items-center gap-3">
                <ShieldAlert className="w-6 h-6 text-rose-400" />
                <h3 className="text-xl font-display text-[#F1EDE4]">رصاصة الصياد الأخيرة</h3>
              </div>
              {gameView.pendingHunterId === effectiveViewerId ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {gameView.players
                    .filter((p) => p.isAlive)
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => sendWs({ type: 'game:hunter_shot', targetId: p.id })}
                        className="p-3 rounded-lg fantasy-inset border-rose-500/35 hover:bg-rose-950/50 text-sm font-semibold text-[#F1EDE4]"
                      >
                        {p.name}
                      </button>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-slate-300">
                  بانتظار اختيار الصياد للهدف الذي سيأخذه معه قبل متابعة اللعب...
                </p>
              )}
            </div>
          )}

          {(gameView.phase === 'day_announce' || gameView.phase === 'day_discuss') && (
            <div className="p-6 rounded-2xl fantasy-panel space-y-3">
              <h3 className="text-xl font-display text-[#F1EDE4]">تقرير الصباح والنقاش</h3>
              <p className="text-sm text-slate-300">
                {gameView.lastNightDeaths.length === 0
                  ? 'انقضى الليل دون ضحايا في القلعة.'
                  : `الضحايا الليلة الماضية: ${gameView.lastNightDeaths.map((d) => d.playerName).join('، ')}`}
              </p>
              <p className="text-xs text-slate-400">{gameView.voicePermission.reasonAr}</p>
            </div>
          )}

          {gameView.phase === 'voting' && (
            <div className="p-6 rounded-2xl fantasy-panel border-amber-500/30 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-display text-[#F1EDE4] flex items-center gap-2">
                  <Vote className="w-5 h-5 text-amber-400" />
                  <span>التصويت النهاري</span>
                </h3>
                <span className="text-xs font-mono-num text-slate-400">
                  أدلى {gameView.totalVotesCast} / {gameView.aliveCount} بصوته
                </span>
              </div>

              {!gameView.viewerIsAlive ? (
                <p className="text-sm text-slate-400">
                  اللاعبون الأحياء فقط يشاركون في التصويت.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {gameView.players
                      .filter((p) => p.isAlive && p.id !== effectiveViewerId)
                      .map((p) => {
                        const tally = gameView.voteCounts[p.id] ?? 0;
                        const selected = gameView.viewerVote === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => sendWs({ type: 'game:vote', targetId: p.id })}
                            className={`p-3 rounded-lg border text-sm font-semibold flex items-center justify-between transition-colors ${
                              selected
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                : 'fantasy-inset text-[#F1EDE4] hover:border-amber-500/40'
                            }`}
                          >
                            <span className="truncate">{p.name}</span>
                            {tally > 0 && (
                              <span className="font-mono-num text-xs text-amber-400">{tally}</span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'game:vote', targetId: 'skip' })}
                    className={`w-full py-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                      gameView.viewerVote === 'skip'
                        ? 'bg-slate-700 border-slate-400 text-white'
                        : 'fantasy-inset text-slate-300'
                    }`}
                  >
                    الامتناع عن التصويت هذه الجولة
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Last Vote Breakdown */}
          {gameView.lastVoteBreakdown.length > 0 && (
            <div className="p-5 rounded-2xl fantasy-panel space-y-3">
              <h3 className="text-base font-display text-[#F1EDE4]">تفاصيل التصويت الأخير</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {gameView.lastVoteBreakdown.map((entry) => (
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

          {/* Players Roster Table with Speaking Status, Local Mute & Host Moderation */}
          <div className="p-5 rounded-2xl fantasy-panel space-y-3">
            <h3 className="text-lg font-display text-[#F1EDE4]">المشاركون في القلعة</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {gameView.players.map((p) => {
                const speakingNow = voice.isPlayerSpeaking(p);
                const locallyMuted = Boolean(voice.locallyMutedIds[p.id]);
                return (
                  <div
                    key={p.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                      !p.isAlive
                        ? 'fantasy-inset border-rose-900/30 opacity-60'
                        : speakingNow
                          ? 'bg-emerald-950/20 border-emerald-500/50'
                          : 'fantasy-inset'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerCrestBadge avatarId={p.avatarId} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#F1EDE4]">
                          <span className="truncate">{p.name}</span>
                          {speakingNow ? (
                            <Mic
                              className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                              aria-label="يتحدث الآن"
                            />
                          ) : p.isServerMuted || p.isMutedInVoice ? (
                            <MicOff
                              className={`w-3.5 h-3.5 shrink-0 ${
                                p.isServerMuted ? 'text-rose-400' : 'text-slate-500'
                              }`}
                              aria-label="المايك مكتوم"
                            />
                          ) : (
                            <Mic className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-label="المايك مفتوح" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {p.isAlive ? 'حي' : 'مُقصى'}
                          {!p.isConnected ? ' · منقطع' : ''}
                          {p.visibleRole ? ` · ${ROLE_DEFINITIONS[p.visibleRole].nameAr}` : ''}
                          {p.isLoverWithViewer ? ' · شريكك' : ''}
                          {locallyMuted ? ' · مكتوم لديك' : ''}
                        </div>
                      </div>
                    </div>

                    {p.id !== effectiveViewerId && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => voice.toggleLocalMutePeer(p.id)}
                          title={locallyMuted ? 'إلغاء كتمه لدي' : 'كتمه لدي فقط'}
                          aria-label={locallyMuted ? 'إلغاء كتمه لدي' : 'كتمه لدي فقط'}
                          className={`p-1.5 rounded-md border transition-colors ${
                            locallyMuted
                              ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                              : 'bg-[#141923] border-white/10 text-slate-300 hover:text-amber-400'
                          }`}
                        >
                          {locallyMuted ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {isHost && (
                          <button
                            type="button"
                            onClick={() =>
                              sendWs({
                                type: 'room:server_mute',
                                targetId: p.id,
                                muted: !p.isServerMuted,
                              })
                            }
                            title={p.isServerMuted ? 'فك الكتم الإداري للجميع' : 'كتم إداري للجميع'}
                            aria-label={p.isServerMuted ? 'فك الكتم الإداري للجميع' : 'كتم إداري للجميع'}
                            className={`p-1.5 rounded-md border transition-colors ${
                              p.isServerMuted
                                ? 'bg-rose-950/50 border-rose-500/50 text-rose-300'
                                : 'bg-[#141923] border-white/10 text-slate-300 hover:text-rose-400'
                            }`}
                          >
                            {p.isServerMuted ? (
                              <Mic className="w-3.5 h-3.5" />
                            ) : (
                              <MicOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Sidebar: Chat & Event Chronicle (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Chat Panel */}
          <div className="p-5 rounded-2xl fantasy-panel flex flex-col h-80">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-display text-[#F1EDE4]">التواصل</h3>
              {isWolfTeam && (
                <div className="inline-flex items-center gap-1 p-0.5 fantasy-inset rounded-lg">
                  <button
                    type="button"
                    onClick={() => setChatChannel('public')}
                    className={`px-2.5 py-1 text-[11px] rounded-md whitespace-nowrap ${
                      chatChannel === 'public'
                        ? 'fantasy-cta font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    العام{unreadPublic > 0 ? ` (${unreadPublic})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatChannel('wolves')}
                    className={`px-2.5 py-1 text-[11px] rounded-md whitespace-nowrap ${
                      chatChannel === 'wolves'
                        ? 'bg-rose-600 text-white font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    الذئاب{unreadWolves > 0 ? ` (${unreadWolves})` : ''}
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pl-1">
              {chats
                .filter((c) => c.channel === chatChannel)
                .map((m) => (
                  <div key={m.id} className="text-xs leading-relaxed">
                    <span
                      className={`font-semibold ml-1.5 ${
                        m.channel === 'wolves' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    >
                      {m.senderName}:
                    </span>
                    <span className="text-slate-200">{m.text}</span>
                  </div>
                ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                sendWs({ type: 'chat:send', channel: chatChannel, text: chatText });
                setChatText('');
              }}
              className="pt-3 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={chatChannel === 'wolves' ? 'همس للذئاب...' : 'رسالة للمجلس...'}
                className="flex-1 fantasy-inset rounded-lg px-3 py-2 text-xs text-[#F1EDE4]"
              />
              <button
                type="submit"
                className="p-2 fantasy-cta rounded-lg"
                aria-label="إرسال"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Public Events Log */}
          <div className="p-5 rounded-2xl fantasy-panel space-y-3">
            <h3 className="text-lg font-display text-[#F1EDE4]">سجل أحداث القلعة</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto pl-1">
              {gameView.publicEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="text-xs text-slate-300 py-1.5 border-b border-amber-500/10 last:border-0"
                >
                  <span className="text-amber-400 font-mono-num ml-1.5">[ج{evt.round}]</span>
                  <span>{evt.textAr}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
