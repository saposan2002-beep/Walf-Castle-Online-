import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  OAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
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
import type { Faction } from '../shared/types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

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

export async function signInWithGoogle(): Promise<User | null> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithApple(): Promise<User | null> {
  const result = await signInWithPopup(auth, appleProvider);
  return result.user;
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
    case 'auth/unauthorized-domain':
      return 'هذا النطاق غير مضاف في قائمة النطاقات المصرح بها داخل إعدادات المصادقة.';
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
