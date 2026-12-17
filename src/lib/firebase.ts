import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { registerPlugin } from '@capacitor/core';
import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  OAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  getRedirectResult,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
  type UserCredential,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { getApiBaseUrl, getShareBaseUrl, isNativeAndroidApp } from './serverUrl';
import type { Faction } from '../shared/types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
})();
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

interface NativeAuthReturnPluginInterface {
  startWatch(options: { serverUrl: string; session: string }): Promise<void>;
  stopWatch(): Promise<void>;
}

const NativeAuthReturn = registerPlugin<NativeAuthReturnPluginInterface>('NativeAuthReturn');

const APK_AUTH_SESSION_STORAGE_KEY = 'wolf_castle_apk_auth_session_v2';
const APK_AUTH_SESSION_TTL_MS = 15 * 60 * 1000;
let nativeCredentialExchangeInFlight = false;
let nativePollInFlight: Promise<'signed_in' | 'pending' | 'none'> | null = null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  avatarId: string;
  soundEnabled: boolean;
  voiceAutoMute: boolean;
  gamesPlayed: number;
  wins: number;
  losses: number;
  wolfWins: number;
  villagerWins: number;
  soloWins: number;
}

export interface MatchRecordItem {
  id: string;
  ownerId: string;
  roomName: string;
  mode: 'online' | 'offline';
  winnerFaction: 'villagers' | 'wolves' | 'independent' | 'draw';
  winReason: string;
  playerCount: number;
  myRole: string;
  myFaction: Faction;
  won: boolean;
  roundsCount: number;
  createdAtMs: number;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  avatarId: string;
  gamesPlayed: number;
  wins: number;
  wolfWins: number;
  villagerWins: number;
  soloWins: number;
}

function generateApkAuthSessionId(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getPendingNativeAuthSession(): string {
  try {
    const raw = localStorage.getItem(APK_AUTH_SESSION_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { session?: string; createdAt?: number };
    if (
      !parsed?.session ||
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > APK_AUTH_SESSION_TTL_MS
    ) {
      localStorage.removeItem(APK_AUTH_SESSION_STORAGE_KEY);
      return '';
    }
    return parsed.session;
  } catch {
    return '';
  }
}

function savePendingNativeAuthSession(session: string): void {
  try {
    localStorage.setItem(
      APK_AUTH_SESSION_STORAGE_KEY,
      JSON.stringify({ session, createdAt: Date.now() }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPendingNativeAuthSession(): void {
  try {
    localStorage.removeItem(APK_AUTH_SESSION_STORAGE_KEY);
    sessionStorage.removeItem('wolf_castle_apk_auth_session');
  } catch {
    // Ignore storage errors
  }
  if (isNativeAndroidApp()) {
    void NativeAuthReturn.stopWatch().catch(() => {});
  }
}

export function startNativeAuthReturnWatch(session: string): void {
  if (!isNativeAndroidApp() || !session) return;
  const serverUrl = getApiBaseUrl();
  if (!serverUrl) return;
  void NativeAuthReturn.startWatch({ serverUrl, session }).catch(() => {});
}

export function getNativeAuthBridgeUrl(sessionOverride?: string): string {
  const session = sessionOverride || getPendingNativeAuthSession();
  const bridgeBase = getShareBaseUrl();
  const params = new URLSearchParams({
    apk_auth: 'google',
  });
  if (session) {
    params.set('session', session);
  }
  return `${bridgeBase}/?${params.toString()}`;
}

export async function launchExternalSystemBrowser(url: string): Promise<void> {
  // Open inside a Chrome Custom Tab hosted in MainActivity's Android task so
  // HTTP 302 redirects and NativeAuthReturn (FLAG_ACTIVITY_CLEAR_TOP | SINGLE_TOP)
  // automatically dismiss the tab and return directly to the app.
  try {
    await Browser.open({
      url,
      toolbarColor: '#080A0F',
      presentationStyle: 'fullscreen',
    });
  } catch {
    window.location.assign(url);
  }
}

export async function checkNativeAuthServerHealth(): Promise<{
  reachable: boolean;
  apkAuthSupported: boolean;
  serverOrigin: string;
}> {
  const serverOrigin = getApiBaseUrl();
  if (!serverOrigin) {
    return { reachable: false, apkAuthSupported: false, serverOrigin: '' };
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(`${serverOrigin}/api/health`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!resp.ok) {
      return { reachable: false, apkAuthSupported: false, serverOrigin };
    }
    const data = (await resp.json()) as { ok?: boolean; apkAuth?: boolean };
    return {
      reachable: Boolean(data?.ok),
      apkAuthSupported: Boolean(data?.apkAuth),
      serverOrigin,
    };
  } catch {
    return { reachable: false, apkAuthSupported: false, serverOrigin };
  } finally {
    window.clearTimeout(timeout);
  }
}

async function completeNativeGoogleCredential(
  idToken: string,
  accessToken: string,
): Promise<boolean> {
  if ((!idToken && !accessToken) || nativeCredentialExchangeInFlight) {
    return false;
  }
  nativeCredentialExchangeInFlight = true;
  try {
    const attempts: Array<[string | null, string | null]> = [];
    if (idToken && accessToken) {
      attempts.push([idToken, accessToken], [null, accessToken], [idToken, null]);
    } else if (idToken) {
      attempts.push([idToken, null]);
    } else {
      attempts.push([null, accessToken]);
    }

    let lastError: unknown = null;
    for (const [tryId, tryAccess] of attempts) {
      try {
        const credential = GoogleAuthProvider.credential(tryId, tryAccess);
        await signInWithCredential(auth, credential);
        clearPendingNativeAuthSession();
        return true;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError ?? new Error('تعذر تفعيل جلسة حساب جوجل داخل التطبيق.');
  } finally {
    nativeCredentialExchangeInFlight = false;
  }
}

export async function checkPendingNativeGoogleSignIn(
  sessionOverride?: string,
): Promise<'signed_in' | 'pending' | 'none'> {
  if (!isNativeAndroidApp()) return 'none';
  if (auth.currentUser) {
    clearPendingNativeAuthSession();
    return 'signed_in';
  }
  const session = sessionOverride?.trim() || getPendingNativeAuthSession();
  if (!session) return 'none';

  if (nativePollInFlight) {
    return nativePollInFlight;
  }

  const run = async (): Promise<'signed_in' | 'pending' | 'none'> => {
    const apiBase = getApiBaseUrl();
    if (!apiBase) return 'pending';

    const resp = await fetch(
      `${apiBase}/api/apk-auth/poll?session=${encodeURIComponent(session)}`,
      { cache: 'no-store' },
    );
    if (!resp.ok) return 'pending';
    const data = (await resp.json()) as {
      status?: string;
      idToken?: string;
      accessToken?: string;
    };
    if (data.status === 'ready' && (data.idToken || data.accessToken)) {
      const ok = await completeNativeGoogleCredential(data.idToken || '', data.accessToken || '');
      return ok ? 'signed_in' : 'pending';
    }
    return 'pending';
  };

  nativePollInFlight = run().finally(() => {
    nativePollInFlight = null;
  });
  return nativePollInFlight;
}

export async function signInWithGoogle(): Promise<User | null> {
  if (isNativeAndroidApp()) {
    const session = generateApkAuthSessionId();
    savePendingNativeAuthSession(session);
    startNativeAuthReturnWatch(session);
    const bridgeUrl = getNativeAuthBridgeUrl(session);
    await launchExternalSystemBrowser(bridgeUrl);
    return null;
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export interface ApkHandoffResult {
  idToken: string;
  accessToken: string;
  serverSynced: boolean;
  sessionId: string;
}

async function finalizeApkHandoffCredential(
  result: UserCredential,
  sessionId?: string | null,
): Promise<ApkHandoffResult | null> {
  const cred = GoogleAuthProvider.credentialFromResult(result);
  const idToken = cred?.idToken || '';
  const accessToken = cred?.accessToken || '';
  if (!idToken && !accessToken) {
    return null;
  }

  const cleanSession = (sessionId || '').trim();
  let serverSynced = false;
  if (cleanSession) {
    try {
      const firebaseIdToken = await result.user.getIdToken();
      const resp = await fetch('/api/apk-auth/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${firebaseIdToken}`,
        },
        body: JSON.stringify({
          session: cleanSession,
          idToken,
          accessToken,
        }),
      });
      serverSynced = resp.ok;
    } catch {
      serverSynced = false;
    }
  }

  return {
    idToken,
    accessToken,
    serverSynced,
    sessionId: cleanSession,
  };
}

export async function completePendingApkRedirectHandoff(
  sessionId?: string | null,
): Promise<ApkHandoffResult | null> {
  const result = await getRedirectResult(auth);
  if (!result) return null;
  return finalizeApkHandoffCredential(result, sessionId);
}

export async function signInWithGoogleForApkHandoff(
  sessionId?: string | null,
): Promise<ApkHandoffResult | 'redirecting' | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return finalizeApkHandoffCredential(result, sessionId);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return 'redirecting';
    }
    throw err;
  }
}

export async function signInWithApple(): Promise<User | null> {
  if (isNativeAndroidApp()) {
    throw new Error(
      'تسجيل الدخول بحساب أبل غير متاح حالياً داخل تطبيق أندرويد؛ يرجى استخدام المتابعة بواسطة جوجل أو الدخول كضيف.',
    );
  }
  const result = await signInWithPopup(auth, appleProvider);
  return result.user;
}

export function subscribeNativeAuthDeepLink(callbacks: {
  onSuccess: () => void;
  onError: (message: string) => void;
}): () => void {
  if (!isNativeAndroidApp()) {
    return () => {};
  }

  let removed = false;
  let urlListenerHandle: { remove: () => Promise<void> } | null = null;
  let stateListenerHandle: { remove: () => Promise<void> } | null = null;
  let browserFinishedHandle: { remove: () => Promise<void> } | null = null;

  const handleIncomingAuthUrl = async (url: string | undefined) => {
    if (!url || !url.startsWith('com.wolfcastle.game://auth')) return;

    void NativeAuthReturn.stopWatch().catch(() => {});

    try {
      await Browser.close();
    } catch {
      // Custom tab already closed by CLEAR_TOP or external browser
    }

    if (auth.currentUser) {
      clearPendingNativeAuthSession();
      if (!removed) {
        callbacks.onSuccess();
      }
      return;
    }

    try {
      const parsed = new URL(url);
      const errParam = parsed.searchParams.get('error');
      if (errParam) {
        clearPendingNativeAuthSession();
        callbacks.onError(errParam);
        return;
      }

      const provider = parsed.searchParams.get('provider');
      const deepLinkSession = parsed.searchParams.get('session') || '';
      const idToken = parsed.searchParams.get('idToken') || '';
      const accessToken = parsed.searchParams.get('accessToken') || '';

      if (provider === 'google' && (idToken || accessToken)) {
        const ok = await completeNativeGoogleCredential(idToken, accessToken);
        if ((ok || auth.currentUser) && !removed) {
          callbacks.onSuccess();
        }
      } else {
        const polled = await checkPendingNativeGoogleSignIn(deepLinkSession || undefined);
        if ((polled === 'signed_in' || auth.currentUser) && !removed) {
          callbacks.onSuccess();
        } else if (!removed && !nativeCredentialExchangeInFlight) {
          callbacks.onError('لم تكتمل بيانات المصادقة العائدة من المتصفح.');
        }
      }
    } catch (err) {
      if (!removed && !auth.currentUser) {
        callbacks.onError(formatAuthErrorAr(err));
      }
    }
  };

  const pollOnceIfPending = async () => {
    if (removed || !getPendingNativeAuthSession()) return;
    try {
      const status = await checkPendingNativeGoogleSignIn();
      if (status === 'signed_in' && !removed) {
        callbacks.onSuccess();
      }
    } catch (err) {
      if (!removed) {
        callbacks.onError(formatAuthErrorAr(err));
      }
    }
  };

  void CapacitorApp.getLaunchUrl()
    .then((launch) => {
      if (!removed && launch?.url) {
        void handleIncomingAuthUrl(launch.url);
      }
    })
    .catch(() => {});

  void CapacitorApp.addListener('appUrlOpen', ({ url }) => {
    void handleIncomingAuthUrl(url);
  }).then((handle) => {
    if (removed) {
      void handle.remove();
    } else {
      urlListenerHandle = handle;
    }
  });

  void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      void pollOnceIfPending();
    }
  }).then((handle) => {
    if (removed) {
      void handle.remove();
    } else {
      stateListenerHandle = handle;
    }
  });

  void Browser.addListener('browserFinished', () => {
    void pollOnceIfPending();
  }).then((handle) => {
    if (removed) {
      void handle.remove();
    } else {
      browserFinishedHandle = handle;
    }
  });

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void pollOnceIfPending();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const pollTimer = window.setInterval(() => {
    if (getPendingNativeAuthSession()) {
      void pollOnceIfPending();
    }
  }, 1500);

  return () => {
    removed = true;
    window.clearInterval(pollTimer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (urlListenerHandle) {
      void urlListenerHandle.remove();
    }
    if (stateListenerHandle) {
      void stateListenerHandle.remove();
    }
    if (browserFinishedHandle) {
      void browserFinishedHandle.remove();
    }
  };
}

export function formatAuthErrorAr(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
    case 'auth/popup-blocked':
      return 'قام المتصفح بحظر نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.';
    case 'auth/operation-not-allowed':
      return 'مزود تسجيل الدخول هذا غير مفعّل حالياً في إعدادات Firebase Authentication.';
    case 'auth/account-exists-with-different-credential':
      return 'يوجد حساب مسجّل مسبقاً بنفس البريد الإلكتروني عبر مزود دخول آخر.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return host
        ? `النطاق (${host}) غير مضاف في قائمة النطاقات المصرح بها داخل إعدادات Firebase Authentication.`
        : 'هذا النطاق غير مضاف في قائمة النطاقات المصرح بها داخل إعدادات المصادقة.';
    }
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بالشبكة أثناء تسجيل الدخول. تحقق من اتصالك بالإنترنت.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'حدث خطأ أثناء تسجيل الدخول. حاول مرة أخرى.';
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function getOrCreateUserProfile(user: User): Promise<UserProfileDoc> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: String(data.uid),
        displayName: String(data.displayName || user.displayName || 'حارس القلعة').slice(0, 40),
        avatarId: String(data.avatarId || 'crest_wolf'),
        soundEnabled: Boolean(data.soundEnabled ?? true),
        voiceAutoMute: Boolean(data.voiceAutoMute ?? false),
        gamesPlayed: Number(data.gamesPlayed ?? 0),
        wins: Number(data.wins ?? 0),
        losses: Number(data.losses ?? 0),
        wolfWins: Number(data.wolfWins ?? 0),
        villagerWins: Number(data.villagerWins ?? 0),
        soloWins: Number(data.soloWins ?? 0),
      };
    }

    const cleanName = (user.displayName || 'حارس القلعة').trim().slice(0, 40) || 'حارس القلعة';
    const initialDoc = {
      uid: user.uid,
      displayName: cleanName,
      avatarId: 'crest_wolf',
      soundEnabled: true,
      voiceAutoMute: false,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      wolfWins: 0,
      villagerWins: 0,
      soloWins: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, initialDoc);
    return {
      uid: user.uid,
      displayName: cleanName,
      avatarId: 'crest_wolf',
      soundEnabled: true,
      voiceAutoMute: false,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      wolfWins: 0,
      villagerWins: 0,
      soloWins: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncLeaderboardEntry(profile: UserProfileDoc): Promise<void> {
  const path = `leaderboard/${profile.uid}`;
  try {
    const cleanGames = Math.max(0, Math.min(100000, Math.trunc(profile.gamesPlayed)));
    const cleanWins = Math.max(0, Math.min(cleanGames, Math.trunc(profile.wins)));
    await setDoc(doc(db, 'leaderboard', profile.uid), {
      uid: profile.uid,
      displayName: profile.displayName.trim().slice(0, 40) || 'حارس القلعة',
      avatarId: profile.avatarId.slice(0, 32) || 'crest_wolf',
      gamesPlayed: cleanGames,
      wins: cleanWins,
      wolfWins: Math.max(0, Math.min(100000, Math.trunc(profile.wolfWins))),
      villagerWins: Math.max(0, Math.min(100000, Math.trunc(profile.villagerWins))),
      soloWins: Math.max(0, Math.min(100000, Math.trunc(profile.soloWins))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserSettings(
  uid: string,
  updates: {
    displayName: string;
    avatarId: string;
    soundEnabled: boolean;
    voiceAutoMute: boolean;
  },
  currentProfile?: UserProfileDoc | null,
): Promise<void> {
  const path = `users/${uid}`;
  const cleanName = updates.displayName.trim().slice(0, 40) || 'حارس القلعة';
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      avatarId: updates.avatarId,
      soundEnabled: updates.soundEnabled,
      voiceAutoMute: updates.voiceAutoMute,
      updatedAt: serverTimestamp(),
    });
    if (currentProfile) {
      await syncLeaderboardEntry({
        ...currentProfile,
        displayName: cleanName,
        avatarId: updates.avatarId,
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordCompletedMatch(
  uid: string,
  profile: UserProfileDoc,
  payload: {
    roomName: string;
    mode: 'online' | 'offline';
    winnerFaction: 'villagers' | 'wolves' | 'independent' | 'draw';
    winReason: string;
    playerCount: number;
    myRole: string;
    myFaction: Faction;
    won: boolean;
    roundsCount: number;
  },
): Promise<void> {
  const matchesPath = 'matches';
  try {
    await addDoc(collection(db, matchesPath), {
      ownerId: uid,
      roomName: payload.roomName.trim().slice(0, 64) || 'قلعة الذئاب',
      mode: payload.mode,
      winnerFaction: payload.winnerFaction,
      winReason: payload.winReason.trim().slice(0, 200) || 'انتهت المواجهة.',
      playerCount: Math.max(3, Math.min(30, payload.playerCount)),
      myRole: payload.myRole.slice(0, 40),
      myFaction: payload.myFaction,
      won: payload.won,
      roundsCount: Math.max(1, Math.min(100, payload.roundsCount)),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, matchesPath);
  }

  const nextGames = profile.gamesPlayed + 1;
  const nextWins = profile.wins + (payload.won ? 1 : 0);
  const nextLosses = profile.losses + (payload.won ? 0 : 1);
  const nextWolfWins = profile.wolfWins + (payload.won && payload.myFaction === 'wolves' ? 1 : 0);
  const nextVillagerWins =
    profile.villagerWins + (payload.won && payload.myFaction === 'villagers' ? 1 : 0);
  const nextSoloWins = profile.soloWins + (payload.won && payload.myFaction === 'independent' ? 1 : 0);

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      gamesPlayed: nextGames,
      wins: nextWins,
      losses: nextLosses,
      wolfWins: nextWolfWins,
      villagerWins: nextVillagerWins,
      soloWins: nextSoloWins,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  await syncLeaderboardEntry({
    ...profile,
    gamesPlayed: nextGames,
    wins: nextWins,
    losses: nextLosses,
    wolfWins: nextWolfWins,
    villagerWins: nextVillagerWins,
    soloWins: nextSoloWins,
  }).catch(() => {});
}

export async function fetchUserMatches(uid: string): Promise<MatchRecordItem[]> {
  const path = 'matches';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        roomName: String(data.roomName),
        mode: data.mode === 'offline' ? 'offline' : 'online',
        winnerFaction: data.winnerFaction,
        winReason: String(data.winReason),
        playerCount: Number(data.playerCount),
        myRole: String(data.myRole),
        myFaction: data.myFaction,
        won: Boolean(data.won),
        roundsCount: Number(data.roundsCount),
        createdAtMs: ts,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLeaderboard(maxItems = 15): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      orderBy('wins', 'desc'),
      limit(Math.max(1, Math.min(50, maxItems))),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'حارس القلعة').slice(0, 40),
        avatarId: String(data.avatarId || 'crest_wolf'),
        gamesPlayed: Number(data.gamesPlayed ?? 0),
        wins: Number(data.wins ?? 0),
        wolfWins: Number(data.wolfWins ?? 0),
        villagerWins: Number(data.villagerWins ?? 0),
        soloWins: Number(data.soloWins ?? 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
