import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  allAlivePlayersVoted,
  allNightActionsSubmitted,
  beginDiscussionPhase,
  beginNightPhase,
  beginVotingPhase,
  buildSanitizedGameView,
  createEmptyDayVotes,
  createEmptyNightActions,
  createInitialGameState,
  getVoicePermission,
  resolveHunterShot,
  resolveNightPhase,
  resolveVotingPhase,
  startMatch,
  submitDayVote,
  submitNightAction,
  type NightActionPayload,
} from './src/shared/engine.ts';
import { DEFAULT_ROOM_SETTINGS } from './src/shared/roles.ts';
import type { AuthoritativeGameState, RoomDirectoryEntry, RoomSettings } from './src/shared/types.ts';

interface ClientConnection {
  ws: WebSocket;
  playerId: string | null;
  roomId: string | null;
  isAlive: boolean;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  channel: 'public' | 'wolves';
  text: string;
  timestamp: number;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const SNAPSHOT_FILE = path.resolve(DATA_DIR, 'rooms_snapshot.json');
const SESSION_SECRET_FILE = path.resolve(DATA_DIR, 'session_secret.txt');

function loadOrCreateSessionSecret(): string {
  const fromEnv = process.env.SESSION_SIGNING_SECRET?.trim();
  if (fromEnv) return fromEnv;
  try {
    if (SESSION_SECRET_FILE.startsWith(DATA_DIR + path.sep)) {
      if (fs.existsSync(SESSION_SECRET_FILE)) {
        const existing = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
        if (existing.length >= 32) return existing;
      }
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
      return generated;
    }
  } catch (err) {
    console.warn('Could not persist session secret, falling back to ephemeral key:', err);
  }
  return crypto.randomBytes(32).toString('hex');
}

const SESSION_SIGNING_SECRET = loadOrCreateSessionSecret();

// Load Firebase Project ID for ID token audience/issuer verification
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const rawCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = rawCfg.projectId || '';
  }
} catch {
  firebaseProjectId = '';
}

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiry = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < cachedCertsExpiry && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  cachedCertsExpiry = now + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

async function verifyFirebaseIdToken(idToken: string): Promise<string | null> {
  if (!firebaseProjectId || !idToken) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const validSig = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!validSig) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (payload.iat && payload.iat > nowSec + 60) return null;

    return payload.sub;
  } catch {
    return null;
  }
}

function signGuestSession(guestId: string): string {
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(guestId)
    .digest('base64url');
  return `${guestId}.${sig}`;
}

function verifyGuestSession(token: string | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const guestId = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!guestId.startsWith('guest_')) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(guestId)
    .digest('base64url');
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length) return null;
  return crypto.timingSafeEqual(bufA, bufB) ? guestId : null;
}

function hashRoomPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyRoomPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const app = express();
app.use(express.json());

// Allow Capacitor Android/iOS WebView origins and valid HTTPS app origins cleanly
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  const host = String(Array.isArray(rawHost) ? rawHost[0] : rawHost).split(',')[0].trim();
  const isAllowedOrigin =
    typeof origin === 'string' &&
    (origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin.startsWith('http://localhost:') ||
      origin.startsWith('https://localhost:') ||
      origin === 'capacitor://localhost' ||
      (host && (origin === `https://${host}` || origin === `http://${host}`)));

  if (isAllowedOrigin && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (!req.headers.authorization && !origin) {
    // Same-origin non-CORS or server-to-server requests do not need wildcard ACAO
  } else if (origin && /^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(origin) && !req.headers.authorization) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const rooms = new Map<string, AuthoritativeGameState>();
const roomCodes = new Map<string, string>(); // roomCode -> roomId
const roomChats = new Map<string, ChatMessage[]>();
const roomSockets = new Map<string, Set<ClientConnection>>();
const hostFailoverTimers = new Map<string, NodeJS.Timeout>();

let persistTimer: NodeJS.Timeout | null = null;

function persistRoomsNow(): void {
  try {
    if (!SNAPSHOT_FILE.startsWith(DATA_DIR + path.sep)) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload = {
      savedAt: Date.now(),
      rooms: Array.from(rooms.values()),
      chats: Array.from(roomChats.entries()),
    };
    const tmpFile = path.resolve(DATA_DIR, 'rooms_snapshot.tmp.json');
    if (!tmpFile.startsWith(DATA_DIR + path.sep)) return;
    fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpFile, SNAPSHOT_FILE);
  } catch (err) {
    console.error('Snapshot persist error:', err);
  }
}

function schedulePersistRooms(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistRoomsNow();
  }, 400);
}

function loadPersistedRooms(): void {
  try {
    if (!SNAPSHOT_FILE.startsWith(DATA_DIR + path.sep)) return;
    if (!fs.existsSync(SNAPSHOT_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8')) as {
      rooms?: AuthoritativeGameState[];
      chats?: Array<[string, ChatMessage[]]>;
    };
    for (const st of raw.rooms ?? []) {
      for (const p of st.players) {
        p.isConnected = false;
        p.isSpeaking = false;
      }
      rooms.set(st.roomId, st);
      roomCodes.set(st.roomCode, st.roomId);
      roomSockets.set(st.roomId, new Set());
    }
    for (const [rId, msgs] of raw.chats ?? []) {
      if (rooms.has(rId)) {
        roomChats.set(rId, msgs);
      }
    }
  } catch (err) {
    console.error('Snapshot load error:', err);
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return roomCodes.has(code) ? generateRoomCode() : code;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomState(roomId: string): void {
  const state = rooms.get(roomId);
  const conns = roomSockets.get(roomId);
  if (!state || !conns) return;

  for (const conn of conns) {
    if (!conn.playerId) continue;
    const view = buildSanitizedGameView(state, conn.playerId);
    sendJson(conn.ws, { type: 'state:sync', state: view });
  }
  schedulePersistRooms();
}

function broadcastChatHistory(roomId: string): void {
  const state = rooms.get(roomId);
  const conns = roomSockets.get(roomId);
  const allMessages = roomChats.get(roomId) ?? [];
  if (!state || !conns) return;

  for (const conn of conns) {
    if (!conn.playerId) continue;
    const viewer = state.players.find((p) => p.id === conn.playerId);
    const isWolf = viewer?.role === 'werewolf' || viewer?.role === 'white_wolf';
    const isFinished = state.phase === 'results';

    const visibleMessages = allMessages.filter((m) => {
      if (m.channel === 'public') return true;
      return isWolf || isFinished;
    });
    sendJson(conn.ws, { type: 'chat:history', messages: visibleMessages.slice(-60) });
  }
  schedulePersistRooms();
}

function promoteNextHostIfNeeded(state: AuthoritativeGameState, leavingPlayerId?: string): void {
  const hasConnectedHost = state.players.some(
    (p) => p.isHost && p.isConnected && p.id !== leavingPlayerId,
  );
  if (hasConnectedHost) return;

  for (const p of state.players) {
    p.isHost = false;
  }
  const candidate =
    state.players.find((p) => p.isConnected && p.id !== leavingPlayerId) ??
    state.players.find((p) => p.id !== leavingPlayerId) ??
    state.players[0];
  if (candidate) {
    candidate.isHost = true;
    candidate.isReady = true;
  }
}

function clearHostFailoverTimer(roomId: string): void {
  const existing = hostFailoverTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    hostFailoverTimers.delete(roomId);
  }
}

function detachClientFromRoom(conn: ClientConnection, explicitLeave = false): void {
  if (!conn.roomId || !conn.playerId) return;
  const roomId = conn.roomId;
  const playerId = conn.playerId;
  const state = rooms.get(roomId);
  const conns = roomSockets.get(roomId);
  if (conns) {
    conns.delete(conn);
  }

  if (state) {
    const player = state.players.find((p) => p.id === playerId);
    if (player) {
      player.isConnected = false;
      player.isSpeaking = false;
      if (state.status === 'waiting') {
        state.players = state.players.filter((p) => p.id !== playerId);
        if (state.players.length > 0 && !state.players.some((p) => p.isHost)) {
          promoteNextHostIfNeeded(state);
        }
      } else if (player.isHost) {
        if (explicitLeave) {
          promoteNextHostIfNeeded(state, playerId);
        } else {
          // Grace period for refresh before promoting another connected player
          clearHostFailoverTimer(roomId);
          const timer = setTimeout(() => {
            hostFailoverTimers.delete(roomId);
            const curState = rooms.get(roomId);
            if (!curState) return;
            const curHost = curState.players.find((p) => p.isHost);
            if (!curHost || !curHost.isConnected) {
              promoteNextHostIfNeeded(curState);
              broadcastRoomState(roomId);
            }
          }, 20_000);
          hostFailoverTimers.set(roomId, timer);
        }
      }
    }

    if (
      state.players.length === 0 ||
      (conns && conns.size === 0 && state.status === 'waiting')
    ) {
      clearHostFailoverTimer(roomId);
      rooms.delete(state.roomId);
      roomCodes.delete(state.roomCode);
      roomChats.delete(state.roomId);
      roomSockets.delete(state.roomId);
      schedulePersistRooms();
    } else {
      broadcastRoomState(state.roomId);
    }
  }

  conn.roomId = null;
}

async function resolveVerifiedPlayerIdentity(
  conn: ClientConnection,
  msg: Record<string, unknown>,
): Promise<{ playerId: string; guestToken?: string } | null> {
  const idToken = typeof msg.idToken === 'string' ? msg.idToken : '';
  if (idToken) {
    const verifiedUid = await verifyFirebaseIdToken(idToken);
    if (verifiedUid) {
      conn.playerId = verifiedUid;
      return { playerId: verifiedUid };
    }
  }

  // If this socket is already authenticated as a specific player, trust connection binding
  if (conn.playerId && !idToken) {
    return { playerId: conn.playerId };
  }

  // Guest session flow with HMAC-signed guest token
  const guestTokenInput = typeof msg.guestToken === 'string' ? msg.guestToken : '';
  const verifiedGuest = verifyGuestSession(guestTokenInput);
  if (verifiedGuest) {
    conn.playerId = verifiedGuest;
    return { playerId: verifiedGuest };
  }

  // Issue a fresh guest ID (only accept guest_-prefixed client hint if not impersonating UID)
  const rawHint = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
  const newGuestId =
    rawHint.startsWith('guest_') && /^guest_[a-zA-Z0-9_-]{6,40}$/.test(rawHint)
      ? rawHint
      : `guest_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const issuedToken = signGuestSession(newGuestId);
  conn.playerId = newGuestId;
  return { playerId: newGuestId, guestToken: issuedToken };
}

// REST endpoint: public room directory (excludes hidden private rooms unless viewer is a member)
app.get('/api/rooms', (req, res) => {
  const viewerId = typeof req.query.playerId === 'string' ? req.query.playerId.trim() : '';
  const list: RoomDirectoryEntry[] = [];
  for (const state of rooms.values()) {
    const isMember = viewerId ? state.players.some((p) => p.id === viewerId) : false;
    if (state.isPrivate && !isMember) continue;

    const host = state.players.find((p) => p.isHost);
    list.push({
      roomId: state.roomId,
      roomCode: state.roomCode,
      roomName: state.roomName,
      hostName: host?.name ?? 'مالك الغرفة',
      playerCount: state.players.length,
      status: state.status,
      hasPassword: Boolean(state.hasPassword),
      isViewerMember: isMember,
    });
  }
  res.json({ rooms: list });
});

// REST endpoint: WebRTC ICE server config (includes optional server-configured TURN credentials)
app.get('/api/ice-config', (_req, res) => {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  const rawTurnUrls = (process.env.TURN_URL || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  if (rawTurnUrls.length > 0) {
    iceServers.push({
      urls: rawTurnUrls.length === 1 ? rawTurnUrls[0] : rawTurnUrls,
      ...(process.env.TURN_USERNAME ? { username: process.env.TURN_USERNAME } : {}),
      ...(process.env.TURN_CREDENTIAL ? { credential: process.env.TURN_CREDENTIAL } : {}),
    });
  }
  res.json({ iceServers });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, activeRooms: rooms.size, apkAuth: true });
});

// Ephemeral one-time handoff store for Android APK Google sign-in via external browser
interface ApkAuthHandoffEntry {
  uid: string;
  idToken: string;
  accessToken: string;
  expiresAt: number;
}
const apkAuthHandoffs = new Map<string, ApkAuthHandoffEntry>();
const APK_AUTH_SESSION_RE = /^[a-zA-Z0-9_-]{24,128}$/;

function pruneExpiredApkAuthHandoffs(): void {
  const now = Date.now();
  for (const [key, entry] of apkAuthHandoffs.entries()) {
    if (entry.expiresAt <= now) {
      apkAuthHandoffs.delete(key);
    }
  }
}

app.post('/api/apk-auth/complete', async (req, res) => {
  pruneExpiredApkAuthHandoffs();
  const body = (req.body || {}) as Record<string, unknown>;
  const session = typeof body.session === 'string' ? body.session.trim() : '';
  const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
  const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!APK_AUTH_SESSION_RE.test(session)) {
    res.status(400).json({ ok: false, error: 'invalid_session' });
    return;
  }
  if ((!idToken && !accessToken) || idToken.length > 4096 || accessToken.length > 4096) {
    res.status(400).json({ ok: false, error: 'invalid_credentials' });
    return;
  }

  let verifiedUid = 'verified';
  if (firebaseProjectId) {
    const uid = await verifyFirebaseIdToken(bearerToken);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    verifiedUid = uid;
  }

  if (apkAuthHandoffs.size >= 500) {
    const oldestKey = apkAuthHandoffs.keys().next().value;
    if (oldestKey) apkAuthHandoffs.delete(oldestKey);
  }
  apkAuthHandoffs.set(session, {
    uid: verifiedUid,
    idToken,
    accessToken,
    expiresAt: Date.now() + 180_000,
  });
  res.json({ ok: true });
});

app.get('/api/apk-auth/poll', (req, res) => {
  pruneExpiredApkAuthHandoffs();
  const session = typeof req.query.session === 'string' ? req.query.session.trim() : '';
  if (!APK_AUTH_SESSION_RE.test(session)) {
    res.status(400).json({ status: 'invalid' });
    return;
  }
  const entry = apkAuthHandoffs.get(session);
  if (!entry) {
    res.json({ status: 'pending' });
    return;
  }
  apkAuthHandoffs.delete(session);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    status: 'ready',
    idToken: entry.idToken,
    accessToken: entry.accessToken,
  });
});

app.get('/api/apk-auth/poll-status', (req, res) => {
  pruneExpiredApkAuthHandoffs();
  const session = typeof req.query.session === 'string' ? req.query.session.trim() : '';
  res.setHeader('Cache-Control', 'no-store');
  if (!APK_AUTH_SESSION_RE.test(session)) {
    res.status(400).json({ ready: false });
    return;
  }
  res.json({ ready: apkAuthHandoffs.has(session) });
});

app.get('/api/apk-auth/return', (req, res) => {
  const session = typeof req.query.session === 'string' ? req.query.session.trim() : '';
  res.setHeader('Cache-Control', 'no-store');
  if (!APK_AUTH_SESSION_RE.test(session)) {
    res.redirect(302, 'com.wolfcastle.game://auth?provider=google');
    return;
  }
  res.redirect(
    302,
    `com.wolfcastle.game://auth?provider=google&session=${encodeURIComponent(session)}`,
  );
});

async function startServer() {
  loadPersistedRooms();

  const server = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server, path: '/__vite_ws' },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname !== '/__vite_ws') {
      socket.destroy();
    }
  });

  const connections = new Set<ClientConnection>();

  wss.on('connection', (ws) => {
    const conn: ClientConnection = { ws, playerId: null, roomId: null, isAlive: true };
    connections.add(conn);

    ws.on('pong', () => {
      conn.isAlive = true;
    });

    ws.on('message', async (raw) => {
      conn.isAlive = true;
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'ping') {
          sendJson(ws, { type: 'pong', ts: Date.now() });
          return;
        }

        if (type === 'room:create') {
          const identity = await resolveVerifiedPlayerIdentity(conn, msg);
          if (!identity) {
            sendJson(ws, { type: 'error', message: 'تعذر التحقق من هوية اللاعب.' });
            return;
          }
          if (identity.guestToken) {
            sendJson(ws, {
              type: 'auth:session',
              playerId: identity.playerId,
              guestToken: identity.guestToken,
            });
          }

          detachClientFromRoom(conn, true);
          const playerId = identity.playerId;
          const playerName = String(msg.playerName || 'لاعب').trim().slice(0, 32) || 'لاعب';
          const avatarId = String(msg.avatarId || 'crest_wolf');
          const roomName = String(msg.roomName || 'قلعة الذئاب').trim().slice(0, 50) || 'قلعة الذئاب';
          const isPrivate = Boolean(msg.isPrivate);
          const rawPassword = typeof msg.roomPassword === 'string' ? msg.roomPassword.trim() : '';
          const hasPassword = rawPassword.length > 0;
          const passwordHash = hasPassword ? hashRoomPassword(rawPassword) : null;

          const roomCode = generateRoomCode();
          const roomId = `room_${Date.now().toString(36)}_${roomCode}`;
          const settings = (msg.settings as RoomSettings | undefined) ?? { ...DEFAULT_ROOM_SETTINGS };

          const state = createInitialGameState({
            roomId,
            roomCode,
            roomName,
            mode: 'online',
            hostPlayer: { id: playerId, name: playerName, avatarId },
            settings,
            isPrivate,
            hasPassword,
            passwordHash,
          });

          rooms.set(roomId, state);
          roomCodes.set(roomCode, roomId);
          roomChats.set(roomId, []);
          roomSockets.set(roomId, new Set([conn]));

          conn.playerId = playerId;
          conn.roomId = roomId;

          broadcastRoomState(roomId);
          broadcastChatHistory(roomId);
          return;
        }

        if (type === 'room:join') {
          const identity = await resolveVerifiedPlayerIdentity(conn, msg);
          if (!identity) {
            sendJson(ws, { type: 'error', message: 'تعذر التحقق من هوية اللاعب.' });
            return;
          }
          if (identity.guestToken) {
            sendJson(ws, {
              type: 'auth:session',
              playerId: identity.playerId,
              guestToken: identity.guestToken,
            });
          }

          const code = String(msg.roomCode || '').trim().toUpperCase();
          const roomId = roomCodes.get(code);
          if (!roomId) {
            sendJson(ws, {
              type: 'error',
              code: 'ROOM_NOT_FOUND',
              message: 'لم يتم العثور على غرفة بهذا الرمز.',
            });
            return;
          }
          const state = rooms.get(roomId);
          if (!state) {
            sendJson(ws, { type: 'error', message: 'الغرفة لم تعد متاحة.' });
            return;
          }

          const playerId = identity.playerId;
          const playerName = String(msg.playerName || 'لاعب').trim().slice(0, 32) || 'لاعب';
          const avatarId = String(msg.avatarId || 'crest_wolf');

          if (state.kickedPlayerIds?.includes(playerId)) {
            sendJson(ws, {
              type: 'error',
              message: 'تم إخراجك من هذه الغرفة من قِبل مالك الغرفة.',
            });
            return;
          }

          const existing = state.players.find((p) => p.id === playerId);
          if (!existing && state.status !== 'waiting') {
            sendJson(ws, {
              type: 'error',
              message: 'بدأت المباراة بالفعل ولا يمكن الانضمام كلاعب جديد الآن.',
            });
            return;
          }
          if (!existing && state.players.length >= 30) {
            sendJson(ws, { type: 'error', message: 'الغرفة ممتلئة.' });
            return;
          }

          // Verify room password only for new entrants (reconnecting members restore directly)
          if (!existing && state.hasPassword) {
            const rawPassword = typeof msg.roomPassword === 'string' ? msg.roomPassword.trim() : '';
            if (!rawPassword) {
              sendJson(ws, {
                type: 'error',
                code: 'PASSWORD_REQUIRED',
                roomCode: state.roomCode,
                message: 'هذه الغرفة محمية بكلمة مرور. أدخل كلمة المرور للانضمام.',
              });
              return;
            }
            if (!verifyRoomPassword(rawPassword, state.passwordHash)) {
              sendJson(ws, {
                type: 'error',
                code: 'INVALID_PASSWORD',
                roomCode: state.roomCode,
                message: 'كلمة المرور غير صحيحة.',
              });
              return;
            }
          }

          if (conn.roomId && conn.roomId !== roomId) {
            detachClientFromRoom(conn, true);
          }

          clearHostFailoverTimer(roomId);

          if (existing) {
            existing.isConnected = true;
            existing.name = playerName;
            existing.avatarId = avatarId;
          } else {
            state.players.push({
              id: playerId,
              name: playerName,
              avatarId,
              isHost: false,
              isReady: false,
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
              isMutedInVoice: true,
              isServerMuted: false,
              isSpeaking: false,
            });
          }

          conn.playerId = playerId;
          conn.roomId = roomId;
          if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Set());
          // Remove stale sockets for same playerId to avoid duplicate sends
          const set = roomSockets.get(roomId)!;
          for (const oldConn of set) {
            if (oldConn !== conn && oldConn.playerId === playerId) {
              set.delete(oldConn);
            }
          }
          set.add(conn);

          broadcastRoomState(roomId);
          broadcastChatHistory(roomId);
          return;
        }

        if (type === 'room:leave') {
          if (conn.roomId && conn.playerId) {
            const state = rooms.get(conn.roomId);
            if (state && state.status === 'waiting') {
              detachClientFromRoom(conn, true);
              sendJson(ws, { type: 'room:left' });
            } else if (state) {
              const p = state.players.find((pl) => pl.id === conn.playerId);
              if (p) {
                p.isConnected = false;
                p.isSpeaking = false;
                if (p.isHost) {
                  promoteNextHostIfNeeded(state, p.id);
                }
              }
              roomSockets.get(conn.roomId)?.delete(conn);
              conn.roomId = null;
              broadcastRoomState(state.roomId);
              sendJson(ws, { type: 'room:left' });
            }
          }
          return;
        }

        if (!conn.roomId || !conn.playerId) return;
        const state = rooms.get(conn.roomId);
        if (!state) return;
        const actor = state.players.find((p) => p.id === conn.playerId);
        if (!actor) return;

        if (type === 'room:ready') {
          if (state.status !== 'waiting') return;
          actor.isReady = Boolean(msg.ready);
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:update_settings') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'مالك الغرفة فقط يملك صلاحية تعديل الإعدادات.' });
            return;
          }
          if (state.status !== 'waiting') {
            sendJson(ws, { type: 'error', message: 'لا يمكن تغيير الإعدادات أثناء سير المباراة.' });
            return;
          }
          state.settings = { ...state.settings, ...(msg.settings as Partial<RoomSettings>) };
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:update_privacy') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'مالك الغرفة فقط يتحكم في خصوصية الغرفة.' });
            return;
          }
          if (typeof msg.isPrivate === 'boolean') {
            state.isPrivate = msg.isPrivate;
          }
          if (typeof msg.roomPassword === 'string') {
            const clean = msg.roomPassword.trim();
            if (clean.length > 0) {
              state.hasPassword = true;
              state.passwordHash = hashRoomPassword(clean);
            } else {
              state.hasPassword = false;
              state.passwordHash = null;
            }
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:kick') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'مالك الغرفة فقط يملك صلاحية إخراج اللاعبين.' });
            return;
          }
          const targetId = String(msg.targetId || '');
          if (!targetId || targetId === actor.id) return;
          const target = state.players.find((p) => p.id === targetId);
          if (!target) return;
          if (state.status !== 'waiting' && target.isConnected) {
            sendJson(ws, {
              type: 'error',
              message: 'لا يمكن طرد لاعب متصل أثناء سير المباراة حفاظاً على توازن الأدوار.',
            });
            return;
          }
          if (!state.kickedPlayerIds) state.kickedPlayerIds = [];
          if (!state.kickedPlayerIds.includes(targetId)) {
            state.kickedPlayerIds.push(targetId);
          }
          state.players = state.players.filter((p) => p.id !== targetId);
          const conns = roomSockets.get(state.roomId);
          if (conns) {
            for (const c of conns) {
              if (c.playerId === targetId) {
                conns.delete(c);
                c.roomId = null;
                sendJson(c.ws, {
                  type: 'room:kicked',
                  message: 'تم إخراجك من الغرفة بواسطة مالك الغرفة.',
                });
              }
            }
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:server_mute') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'مالك الغرفة فقط يملك صلاحية كتم اللاعبين.' });
            return;
          }
          const targetId = String(msg.targetId || '');
          if (!targetId || targetId === actor.id) return;
          const target = state.players.find((p) => p.id === targetId);
          if (!target) return;
          target.isServerMuted = Boolean(msg.muted);
          if (target.isServerMuted) {
            target.isSpeaking = false;
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:transfer_host') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'مالك الغرفة فقط يمكنه نقل الملكية.' });
            return;
          }
          const targetId = String(msg.targetId || '');
          const target = state.players.find((p) => p.id === targetId);
          if (!target || target.id === actor.id) return;
          actor.isHost = false;
          target.isHost = true;
          target.isReady = true;
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:start') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'مالك الغرفة فقط يملك قرار بدء المباراة وتفعيل الأدوار.' });
            return;
          }
          if (state.status !== 'waiting') return;
          const allReady = state.players.every((p) => p.isHost || p.isReady);
          if (!allReady) {
            sendJson(ws, { type: 'error', message: 'يجب أن يؤكد جميع اللاعبين استعدادهم قبل بدء المباراة.' });
            return;
          }
          startMatch(state);
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:next_phase') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'صلاحية التحكم في الانتقال الفوري لمالك الغرفة فقط.' });
            return;
          }
          if (state.phase === 'prep') {
            beginNightPhase(state);
          } else if (state.phase === 'night') {
            resolveNightPhase(state);
          } else if (state.phase === 'day_announce') {
            beginDiscussionPhase(state);
          } else if (state.phase === 'day_discuss') {
            beginVotingPhase(state);
          } else if (state.phase === 'voting') {
            resolveVotingPhase(state);
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'room:reset_lobby') {
          if (!actor.isHost) {
            sendJson(ws, { type: 'error', message: 'مالك الغرفة فقط يمكنه إعادة ضبط الغرفة.' });
            return;
          }
          state.status = 'waiting';
          state.phase = 'lobby';
          state.round = 0;
          state.phaseEndsAt = null;
          state.nightActions = createEmptyNightActions();
          state.nightWolfPreviewTargetId = null;
          state.dayVotes = createEmptyDayVotes();
          state.pendingHunterId = null;
          state.pendingHunterSourcePhase = null;
          state.lastNightDeaths = [];
          state.lastVoteEliminated = null;
          state.lastVoteBreakdown = [];
          state.publicEvents = [];
          state.result = null;
          for (const p of state.players) {
            p.isAlive = true;
            p.role = null;
            p.isReady = p.isHost;
            p.deathRound = null;
            p.deathCause = null;
            p.lastProtectedTargetId = null;
            p.witchHealUsed = false;
            p.witchPoisonUsed = false;
            p.dousedByArsonist = false;
            p.loverPartnerId = null;
            p.secretLogs = [];
            p.isSpeaking = false;
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'game:night_action') {
          submitNightAction(state, actor.id, msg.action as NightActionPayload);
          if (allNightActionsSubmitted(state)) {
            resolveNightPhase(state);
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'game:vote') {
          submitDayVote(state, actor.id, msg.targetId as string | 'skip');
          if (allAlivePlayersVoted(state)) {
            resolveVotingPhase(state);
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'game:hunter_shot') {
          resolveHunterShot(state, actor.id, String(msg.targetId || ''));
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'chat:send') {
          const text = String(msg.text || '').trim().slice(0, 280);
          if (!text) return;
          const channel = msg.channel === 'wolves' ? 'wolves' : 'public';

          if (channel === 'wolves') {
            const isWolf = actor.role === 'werewolf' || actor.role === 'white_wolf';
            if (!isWolf || !actor.isAlive) return;
          } else {
            if (state.status === 'playing' && (!actor.isAlive || state.phase === 'night')) {
              sendJson(ws, { type: 'error', message: 'الدردشة العامة متاحة للأحياء في النهار فقط.' });
              return;
            }
          }

          const chatList = roomChats.get(state.roomId) ?? [];
          chatList.push({
            id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: actor.id,
            senderName: actor.name,
            channel,
            text,
            timestamp: Date.now(),
          });
          if (chatList.length > 100) chatList.splice(0, chatList.length - 100);
          roomChats.set(state.roomId, chatList);
          broadcastChatHistory(state.roomId);
          return;
        }

        if (type === 'voice:ready') {
          const conns = roomSockets.get(state.roomId);
          if (!conns) return;
          for (const otherConn of conns) {
            if (otherConn.playerId && otherConn.playerId !== actor.id) {
              sendJson(otherConn.ws, {
                type: 'voice:peer_ready',
                playerId: actor.id,
              });
            }
          }
          return;
        }

        if (type === 'voice:mute_toggle') {
          actor.isMutedInVoice = Boolean(msg.muted);
          if (actor.isMutedInVoice) {
            actor.isSpeaking = false;
          }
          broadcastRoomState(state.roomId);
          return;
        }

        if (type === 'voice:speaking') {
          const perm = getVoicePermission(state, actor);
          const nextSpeaking = Boolean(
            msg.speaking && perm.canSpeak && !actor.isMutedInVoice && !actor.isServerMuted,
          );
          if (actor.isSpeaking === nextSpeaking) return;
          actor.isSpeaking = nextSpeaking;

          const actorIsWolf = actor.role === 'werewolf' || actor.role === 'white_wolf';
          const conns = roomSockets.get(state.roomId);
          if (!conns) return;
          for (const targetConn of conns) {
            if (!targetConn.playerId) continue;
            const viewer = state.players.find((p) => p.id === targetConn.playerId);
            if (!viewer) continue;
            // Enforce night secrecy for speaking badge
            if (state.phase === 'night') {
              const viewerIsAliveWolf =
                viewer.isAlive && (viewer.role === 'werewolf' || viewer.role === 'white_wolf');
              const allow =
                (state.settings.allowWolfNightVoice ?? true) && actorIsWolf && viewerIsAliveWolf;
              if (!allow) continue;
            }
            sendJson(targetConn.ws, {
              type: 'voice:speaking_sync',
              playerId: actor.id,
              speaking: nextSpeaking,
            });
          }
          return;
        }

        if (type === 'voice:signal') {
          const toPlayerId = String(msg.toPlayerId || '');
          const isMember = state.players.some((p) => p.id === toPlayerId);
          if (!isMember) return;
          const conns = roomSockets.get(state.roomId);
          if (!conns) return;
          for (const targetConn of conns) {
            if (targetConn.playerId === toPlayerId) {
              sendJson(targetConn.ws, {
                type: 'voice:signal',
                fromPlayerId: actor.id,
                signal: msg.signal,
              });
            }
          }
          return;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'حدث خطأ غير متوقع في الخادم.';
        sendJson(ws, { type: 'error', message });
      }
    });

    ws.on('close', () => {
      connections.delete(conn);
      detachClientFromRoom(conn, false);
    });
  });

  // WebSocket heartbeat for mobile/Android networks to evict dead TCP sockets cleanly
  setInterval(() => {
    for (const conn of connections) {
      if (!conn.isAlive) {
        connections.delete(conn);
        conn.ws.terminate();
        continue;
      }
      conn.isAlive = false;
      if (conn.ws.readyState === WebSocket.OPEN) {
        conn.ws.ping();
      }
    }
  }, 25_000);

  // Authoritative phase timer ticker
  setInterval(() => {
    const now = Date.now();
    for (const state of rooms.values()) {
      if (state.mode !== 'online' || state.status !== 'playing' || !state.phaseEndsAt) continue;
      if (now < state.phaseEndsAt) continue;

      try {
        if (state.phase === 'prep') {
          beginNightPhase(state);
        } else if (state.phase === 'night') {
          resolveNightPhase(state);
        } else if (state.phase === 'day_announce') {
          beginDiscussionPhase(state);
        } else if (state.phase === 'day_discuss') {
          beginVotingPhase(state);
        } else if (state.phase === 'voting') {
          resolveVotingPhase(state);
        } else if (state.phase === 'hunter_revenge' && state.pendingHunterId) {
          const fallbackTarget = state.players.find((p) => p.isAlive);
          if (fallbackTarget) {
            resolveHunterShot(state, state.pendingHunterId, fallbackTarget.id);
          } else {
            state.pendingHunterId = null;
          }
        }
        broadcastRoomState(state.roomId);
      } catch (err) {
        console.error('Timer phase error:', err);
      }
    }
  }, 1000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Wolf Castle server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
