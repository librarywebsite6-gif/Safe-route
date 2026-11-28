import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Part,
} from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

type DeviceType = 'Phone' | 'Tablet' | 'Laptop';

interface StoredUser {
  id: string;
  displayName: string;
  handle: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  avatarColor: string;
  statusNote: string;
  deviceType: DeviceType;
  authProvider?: 'google' | 'phone' | 'whatsapp' | 'guest';
  verified?: boolean;
  signedInAt: number;
}

interface OtpChallenge {
  phone: string;
  channel: 'whatsapp' | 'sms';
  codeHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

interface OAuthStateEntry {
  createdAt: number;
  redirectUri: string;
  openerOrigin: string;
  deviceType: DeviceType;
}

interface TrailPoint {
  lat: number;
  lng: number;
  ts: number;
}

interface LivePeerState {
  id: string;
  displayName: string;
  handle: string;
  avatarColor: string;
  deviceType: DeviceType;
  lat: number;
  lng: number;
  heading: number;
  speedMps: number;
  distanceMeters: number;
  statusNote: string;
  travelMode: 'WALKING' | 'DRIVING' | 'BICYCLING';
  safeShieldOn: boolean;
  trail: TrailPoint[];
  updatedAt: number;
}

interface SafetyCheckinRecord {
  id: string;
  authorName: string;
  authorHandle: string;
  lat: number;
  lng: number;
  category: 'lit_corridor' | 'open_venue' | 'patrol_post' | 'caution_zone';
  title: string;
  note: string;
  createdAt: number;
}

const usersById = new Map<string, StoredUser>();
const usersByPhone = new Map<string, string>();
const usersByGoogleSub = new Map<string, string>();
const otpChallenges = new Map<string, OtpChallenge>();
const oauthStates = new Map<string, OAuthStateEntry>();
const roomsPeers = new Map<string, Map<string, LivePeerState>>();
const socketMeta = new Map<WebSocket, { peerId: string; roomId: string; user: StoredUser | null }>();

const safetyCheckins: SafetyCheckinRecord[] = [
  {
    id: 'chk-1',
    authorName: 'Asha Verma',
    authorHandle: '@asha_v',
    lat: 28.6304,
    lng: 77.2177,
    category: 'lit_corridor',
    title: 'Connaught Place Outer Circle',
    note: 'Bright LED streetlights, busy shops open late, and clear main road footpath.',
    createdAt: Date.now() - 1000 * 60 * 14,
  },
  {
    id: 'chk-2',
    authorName: 'Rohan Mehta',
    authorHandle: '@rohan_m',
    lat: 28.6138,
    lng: 77.2248,
    category: 'open_venue',
    title: 'India Gate Kartavya Path',
    note: 'Well-lit pedestrian path with open evening stalls and steady family crowd.',
    createdAt: Date.now() - 1000 * 60 * 9,
  },
  {
    id: 'chk-3',
    authorName: 'Priya Nair',
    authorHandle: '@priya_n',
    lat: 28.6256,
    lng: 77.2341,
    category: 'patrol_post',
    title: 'Mandi House Police Help Point',
    note: 'Traffic & patrol assistance desk near Metro Gate with bright junction lighting.',
    createdAt: Date.now() - 1000 * 60 * 6,
  },
  {
    id: 'chk-4',
    authorName: 'Kabir Singh',
    authorHandle: '@kabir_s',
    lat: 28.6261,
    lng: 77.2219,
    category: 'caution_zone',
    title: 'Barakhamba Inner Side Lane',
    note: 'Dim tree cover in inner lane after 9 PM; stay on the brighter main road nearby.',
    createdAt: Date.now() - 1000 * 60 * 3,
  },
];

function getRoomMap(roomId: string): Map<string, LivePeerState> {
  const safeRoom = roomId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'public-lounge';
  let room = roomsPeers.get(safeRoom);
  if (!room) {
    room = new Map<string, LivePeerState>();
    roomsPeers.set(safeRoom, room);
  }
  return room;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function signToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): string | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed.uid === 'string' ? parsed.uid : null;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function getAuthenticatedUser(req: express.Request): StoredUser | null {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const cookies = parseCookies(req.headers.cookie);
  const token = bearerToken || cookies.saferoute_session;
  const uid = verifyToken(token);
  if (!uid) return null;
  return usersById.get(uid) || null;
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function normalizeDevice(input: unknown): DeviceType {
  if (input === 'Phone' || input === 'Tablet' || input === 'Laptop') return input;
  return 'Laptop';
}

function normalizePhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  const withPlus = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  const digits = withPlus.slice(1).replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return '';
  return `+${digits}`;
}

function maskPhone(phone: string): string {
  if (phone.length <= 4) return phone;
  return `${phone.slice(0, 3)}••••${phone.slice(-4)}`;
}

function hashOtp(phone: string, code: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`${phone}:${code}`).digest('hex');
}

function setSessionCookie(res: express.Response, token: string): void {
  const maxAge = 60 * 60 * 24 * 7;
  res.setHeader(
    'Set-Cookie',
    `saferoute_session=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    'saferoute_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned',
  );
}

function resolveAppBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/$/, '');
  }
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host || 'localhost:3000';
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto) || (host.includes('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

function isAllowedClientOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1' ||
      u.hostname.endsWith('.run.app')
    );
  } catch {
    return false;
  }
}

function verifyMutationCsrf(req: express.Request): boolean {
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'SafeRoute') return true;
  const origin = req.headers.origin;
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const expectedHost = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  if (origin && expectedHost) {
    try {
      return new URL(origin).host === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.length < 16) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const SITE_CONTROL_TOOLS: FunctionDeclaration[] = [
  {
    name: 'find_safe_route',
    description:
      'Find and show safe routes on Google Maps between a starting location (or user GPS) and a destination. Use whenever the user asks for directions, a safe road, walking/bike/car route between places.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        originText: {
          type: Type.STRING,
          description: 'Starting place or road name. Leave empty if useMyGps is true.',
        },
        destText: {
          type: Type.STRING,
          description: 'Destination place or road name.',
        },
        travelMode: {
          type: Type.STRING,
          description: 'One of WALKING, BICYCLING, or DRIVING.',
        },
        useMyGps: {
          type: Type.BOOLEAN,
          description: 'Set true when the user wants to start from their current live GPS location.',
        },
      },
      required: ['destText'],
    },
  },
  {
    name: 'select_route_option',
    description:
      'Switch among computed routes (safer green, alternate saffron, fastest navy), clear routes, or read route turn-by-turn steps aloud.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        choice: {
          type: Type.STRING,
          description: 'One of: safer, alternate, fastest, clear, speak_steps.',
        },
      },
      required: ['choice'],
    },
  },
  {
    name: 'find_nearby_safe_places',
    description:
      'Search real nearby safe places on Google Maps and open the Nearby Help tab.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: 'One of: police, hospital, transit, open24.',
        },
      },
      required: ['category'],
    },
  },
  {
    name: 'control_map_view',
    description:
      'Control Google Map view settings: switch between road and satellite view, toggle live traffic, enter/exit full-screen map, start/stop live GPS sharing, start/stop test moving pin, toggle walk trail line, center map, or set map click mode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mapType: { type: Type.STRING, description: 'roadmap or hybrid (satellite view)' },
        traffic: { type: Type.BOOLEAN, description: 'true to show live traffic, false to hide' },
        centerMap: { type: Type.BOOLEAN, description: 'true to center map on active pin' },
        fullScreen: { type: Type.BOOLEAN, description: 'true to open full-screen map, false to exit' },
        liveGps: { type: Type.BOOLEAN, description: 'true to start live GPS tracking, false to stop' },
        testMovingPin: { type: Type.BOOLEAN, description: 'true to start test moving pin, false to stop' },
        showTrails: { type: Type.BOOLEAN, description: 'true to show walk line, false to hide' },
        clickMode: { type: Type.STRING, description: 'teleport (Move My Pin) or checkin (Add Road Note)' },
      },
    },
  },
  {
    name: 'switch_website_section_or_tab',
    description:
      'Switch map sidebar tab (routes, nearby, sync), scroll to a website section, or filter Street Safety Notes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: { type: Type.STRING, description: 'routes, nearby, or sync' },
        section: {
          type: Type.STRING,
          description: 'top-hero, live-map, how-it-works, safe-info, or app-photos',
        },
        safetyFilter: {
          type: Type.STRING,
          description: 'all, lit_corridor, open_venue, patrol_post, or caution_zone',
        },
      },
    },
  },
  {
    name: 'manage_live_sharing',
    description: 'Join/switch a Live Share room, copy the share link, or clear the walk trail line.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        roomName: { type: Type.STRING, description: 'Room name like family-walk or home' },
        copyLink: { type: Type.BOOLEAN, description: 'true to copy the live share link to clipboard' },
        clearTrail: { type: Type.BOOLEAN, description: 'true to clear the current walk line trail' },
      },
    },
  },
  {
    name: 'open_account_or_language',
    description:
      'Switch website language between Hindi (hi) and English (en), open Sign In modal (optionally selecting WhatsApp or SMS OTP), or sign out.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        language: { type: Type.STRING, description: 'hi or en' },
        openSignIn: { type: Type.BOOLEAN, description: 'true to open Sign In modal' },
        otpChannel: { type: Type.STRING, description: 'whatsapp or sms' },
        signOut: { type: Type.BOOLEAN, description: 'true to sign out' },
      },
    },
  },
  {
    name: 'post_safety_note',
    description: 'Add a live street safety note onto the map at the user location or map center.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short clear road note title' },
        category: {
          type: Type.STRING,
          description: 'lit_corridor, open_venue, patrol_post, or caution_zone',
        },
        note: { type: Type.STRING, description: 'Short helpful details about lighting, shops, or caution' },
      },
      required: ['title', 'category'],
    },
  },
];

function validateSiteAction(name: string, rawArgs: Record<string, unknown>): Record<string, unknown> | null {
  if (!rawArgs || typeof rawArgs !== 'object') return null;

  if (name === 'find_safe_route') {
    const destText = sanitizeText(rawArgs.destText, 120);
    if (!destText) return null;
    const originText = sanitizeText(rawArgs.originText, 120);
    const travelMode =
      rawArgs.travelMode === 'BICYCLING' || rawArgs.travelMode === 'DRIVING'
        ? rawArgs.travelMode
        : 'WALKING';
    return {
      type: 'find_safe_route',
      destText,
      ...(originText ? { originText } : {}),
      travelMode,
      useMyGps: Boolean(rawArgs.useMyGps) || !originText,
    };
  }

  if (name === 'select_route_option') {
    const choice = rawArgs.choice;
    if (
      choice === 'safer' ||
      choice === 'alternate' ||
      choice === 'fastest' ||
      choice === 'clear' ||
      choice === 'speak_steps'
    ) {
      return { type: 'select_route_option', choice };
    }
    return null;
  }

  if (name === 'find_nearby_safe_places') {
    const cat = rawArgs.category;
    if (cat === 'police' || cat === 'hospital' || cat === 'transit' || cat === 'open24') {
      return { type: 'find_nearby_safe_places', category: cat };
    }
    return null;
  }

  if (name === 'control_map_view') {
    const out: Record<string, unknown> = { type: 'control_map_view' };
    if (rawArgs.mapType === 'roadmap' || rawArgs.mapType === 'hybrid') out.mapType = rawArgs.mapType;
    if (typeof rawArgs.traffic === 'boolean') out.traffic = rawArgs.traffic;
    if (typeof rawArgs.centerMap === 'boolean') out.centerMap = rawArgs.centerMap;
    if (typeof rawArgs.fullScreen === 'boolean') out.fullScreen = rawArgs.fullScreen;
    if (typeof rawArgs.liveGps === 'boolean') out.liveGps = rawArgs.liveGps;
    if (typeof rawArgs.testMovingPin === 'boolean') out.testMovingPin = rawArgs.testMovingPin;
    if (typeof rawArgs.showTrails === 'boolean') out.showTrails = rawArgs.showTrails;
    if (rawArgs.clickMode === 'teleport' || rawArgs.clickMode === 'checkin') out.clickMode = rawArgs.clickMode;
    return Object.keys(out).length > 1 ? out : null;
  }

  if (name === 'switch_website_section_or_tab') {
    const out: Record<string, unknown> = { type: 'switch_website_section_or_tab' };
    if (rawArgs.tab === 'routes' || rawArgs.tab === 'nearby' || rawArgs.tab === 'sync') out.tab = rawArgs.tab;
    if (
      rawArgs.section === 'top-hero' ||
      rawArgs.section === 'live-map' ||
      rawArgs.section === 'how-it-works' ||
      rawArgs.section === 'safe-info' ||
      rawArgs.section === 'app-photos'
    ) {
      out.section = rawArgs.section;
    }
    if (
      rawArgs.safetyFilter === 'all' ||
      rawArgs.safetyFilter === 'lit_corridor' ||
      rawArgs.safetyFilter === 'open_venue' ||
      rawArgs.safetyFilter === 'patrol_post' ||
      rawArgs.safetyFilter === 'caution_zone'
    ) {
      out.safetyFilter = rawArgs.safetyFilter;
    }
    return Object.keys(out).length > 1 ? out : null;
  }

  if (name === 'manage_live_sharing') {
    const out: Record<string, unknown> = { type: 'manage_live_sharing' };
    if (typeof rawArgs.roomName === 'string') {
      const cleaned = rawArgs.roomName.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      if (cleaned) out.roomName = cleaned;
    }
    if (typeof rawArgs.copyLink === 'boolean') out.copyLink = rawArgs.copyLink;
    if (typeof rawArgs.clearTrail === 'boolean') out.clearTrail = rawArgs.clearTrail;
    return Object.keys(out).length > 1 ? out : null;
  }

  if (name === 'open_account_or_language') {
    const out: Record<string, unknown> = { type: 'open_account_or_language' };
    if (rawArgs.language === 'en' || rawArgs.language === 'hi') out.language = rawArgs.language;
    if (typeof rawArgs.openSignIn === 'boolean') out.openSignIn = rawArgs.openSignIn;
    if (rawArgs.otpChannel === 'whatsapp' || rawArgs.otpChannel === 'sms') out.otpChannel = rawArgs.otpChannel;
    if (typeof rawArgs.signOut === 'boolean') out.signOut = rawArgs.signOut;
    return Object.keys(out).length > 1 ? out : null;
  }

  if (name === 'post_safety_note') {
    const title = sanitizeText(rawArgs.title, 60);
    const cat = rawArgs.category;
    if (
      !title ||
      (cat !== 'lit_corridor' && cat !== 'open_venue' && cat !== 'patrol_post' && cat !== 'caution_zone')
    ) {
      return null;
    }
    const note = sanitizeText(rawArgs.note, 180);
    return {
      type: 'post_safety_note',
      title,
      category: cat,
      ...(note ? { note } : {}),
    };
  }

  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const voiceWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(
      request.url || '/',
      `http://${request.headers.host || 'localhost'}`,
    ).pathname;
    if (pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/voice') {
      voiceWss.handleUpgrade(request, socket, head, (ws) => {
        voiceWss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  function broadcastToRoom(roomId: string, payload: unknown, excludeSocket?: WebSocket) {
    const raw = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client === excludeSocket || client.readyState !== WebSocket.OPEN) continue;
      const meta = socketMeta.get(client);
      if (meta && meta.roomId === roomId) {
        client.send(raw);
      }
    }
  }

  function broadcastAll(payload: unknown) {
    const raw = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws/live', `http://${req.headers.host || 'localhost'}`);
    const queryToken = url.searchParams.get('token') || undefined;
    const rawRoom = url.searchParams.get('room') || 'public-lounge';
    const roomId = rawRoom.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'public-lounge';
    const deviceParam = normalizeDevice(url.searchParams.get('device'));

    const cookies = parseCookies(req.headers.cookie);
    const uid = verifyToken(queryToken || cookies.saferoute_session);
    const signedUser = uid ? usersById.get(uid) || null : null;

    // Public visitor ID if not signed in yet, so anyone on phone/laptop can immediately sync
    const peerId = signedUser?.id || `pub_${crypto.randomBytes(4).toString('hex')}`;
    socketMeta.set(ws, { peerId, roomId, user: signedUser });

    const roomMap = getRoomMap(roomId);

    ws.send(
      JSON.stringify({
        type: 'snapshot',
        selfPeerId: peerId,
        roomId,
        peers: Array.from(roomMap.values()),
        checkins: safetyCheckins,
        serverTime: Date.now(),
      }),
    );

    ws.on('message', (rawMsg) => {
      try {
        const msg = JSON.parse(rawMsg.toString());
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', clientTime: msg.clientTime, serverTime: Date.now() }));
          return;
        }

        const currentMeta = socketMeta.get(ws);
        if (!currentMeta) return;

        if (msg.type === 'auth') {
          const authUid = verifyToken(typeof msg.token === 'string' ? msg.token : undefined);
          const nextUser = authUid ? usersById.get(authUid) || null : null;
          if (nextUser) {
            const oldPeerId = currentMeta.peerId;
            const currentRoom = getRoomMap(currentMeta.roomId);
            const oldState = currentRoom.get(oldPeerId);
            if (oldPeerId !== nextUser.id && oldState) {
              currentRoom.delete(oldPeerId);
              broadcastToRoom(currentMeta.roomId, { type: 'peer:leave', peerId: oldPeerId });
              const upgraded: LivePeerState = {
                ...oldState,
                id: nextUser.id,
                displayName: nextUser.displayName,
                handle: nextUser.handle,
                avatarColor: nextUser.avatarColor,
                deviceType: nextUser.deviceType,
                statusNote: nextUser.statusNote,
              };
              currentRoom.set(nextUser.id, upgraded);
              broadcastToRoom(currentMeta.roomId, { type: 'peer:update', peer: upgraded });
            }
            currentMeta.peerId = nextUser.id;
            currentMeta.user = nextUser;
            ws.send(JSON.stringify({ type: 'identity', selfPeerId: nextUser.id }));
          }
          return;
        }

        if (msg.type === 'clear_trail') {
          const currentRoom = getRoomMap(currentMeta.roomId);
          const existing = currentRoom.get(currentMeta.peerId);
          if (existing) {
            existing.trail = [{ lat: existing.lat, lng: existing.lng, ts: Date.now() }];
            existing.distanceMeters = 0;
            broadcastToRoom(currentMeta.roomId, { type: 'peer:update', peer: existing });
          }
          return;
        }

        if (msg.type === 'pos') {
          const lat = Number(msg.lat);
          const lng = Number(msg.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            return;
          }
          const heading = Number.isFinite(Number(msg.heading)) ? Number(msg.heading) : 0;
          const speedMps = Number.isFinite(Number(msg.speedMps)) ? Math.max(0, Number(msg.speedMps)) : 1.2;
          const travelMode =
            msg.travelMode === 'DRIVING' || msg.travelMode === 'BICYCLING' ? msg.travelMode : 'WALKING';

          const currentRoom = getRoomMap(currentMeta.roomId);
          const prev = currentRoom.get(currentMeta.peerId);
          const now = Date.now();

          let distanceMeters = prev?.distanceMeters || 0;
          const trail: TrailPoint[] = prev?.trail ? [...prev.trail] : [];
          const lastPt = trail[trail.length - 1];
          if (!lastPt) {
            trail.push({ lat, lng, ts: now });
          } else {
            const stepDist = haversineMeters(lastPt.lat, lastPt.lng, lat, lng);
            if (stepDist >= 1.5) {
              // Ignore giant teleport jumps > 5km in cumulative walking distance, still record point
              if (stepDist < 5000) {
                distanceMeters += stepDist;
              }
              trail.push({ lat, lng, ts: now });
              if (trail.length > 60) trail.shift();
            }
          }

          const activeUser = currentMeta.user;
          const guestSuffix = currentMeta.peerId.slice(-3).toUpperCase();
          const chosenDevice = normalizeDevice(msg.deviceType || activeUser?.deviceType || deviceParam);
          const guestName = sanitizeText(msg.guestName, 30) || `${chosenDevice} ${guestSuffix}`;

          const updatedPeer: LivePeerState = {
            id: currentMeta.peerId,
            displayName: activeUser?.displayName || guestName,
            handle: activeUser?.handle || `@${chosenDevice.toLowerCase()}_${guestSuffix.toLowerCase()}`,
            avatarColor: activeUser?.avatarColor || '#138808',
            deviceType: chosenDevice,
            lat,
            lng,
            heading,
            speedMps,
            distanceMeters: Math.round(distanceMeters),
            statusNote: sanitizeText(msg.statusNote, 80) || activeUser?.statusNote || 'Live location active',
            travelMode,
            safeShieldOn: Boolean(msg.safeShieldOn ?? true),
            trail,
            updatedAt: now,
          };

          currentRoom.set(currentMeta.peerId, updatedPeer);
          broadcastToRoom(currentMeta.roomId, { type: 'peer:update', peer: updatedPeer });
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      socketMeta.delete(ws);
      if (!meta) return;

      let hasOtherSocket = false;
      for (const [, other] of socketMeta.entries()) {
        if (other.peerId === meta.peerId && other.roomId === meta.roomId) {
          hasOtherSocket = true;
          break;
        }
      }

      if (!hasOtherSocket) {
        const roomMapForClose = getRoomMap(meta.roomId);
        if (roomMapForClose.has(meta.peerId)) {
          roomMapForClose.delete(meta.peerId);
          broadcastToRoom(meta.roomId, { type: 'peer:leave', peerId: meta.peerId });
        }
      }
    });
  });

  app.get('/api/runtime-config', (_req, res) => {
    const mapsApiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({ mapsApiKey });
  });

  app.post('/api/auth/signin', (req, res) => {
    const displayName = sanitizeText(req.body?.displayName, 40);
    const rawHandle = sanitizeText(req.body?.handle, 24).replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
    const email = sanitizeText(req.body?.email, 80);
    const avatarColor = /^#[0-9A-Fa-f]{6}$/.test(req.body?.avatarColor || '')
      ? req.body.avatarColor
      : '#138808';
    const statusNote = sanitizeText(req.body?.statusNote, 80) || 'Live location active';
    const deviceType = normalizeDevice(req.body?.deviceType);

    if (!displayName || displayName.length < 2) {
      res.status(400).json({ error: 'Name must have at least 2 letters.' });
      return;
    }

    const handle = rawHandle
      ? `@${rawHandle}`
      : `@${displayName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'explorer'}`;
    const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const user: StoredUser = {
      id,
      displayName,
      handle,
      email,
      avatarColor,
      statusNote,
      deviceType,
      authProvider: 'guest',
      verified: false,
      signedInAt: Date.now(),
    };

    usersById.set(id, user);
    const token = signToken(id);
    setSessionCookie(res, token);

    res.json({ user, token });
  });

  // Fast Phone + WhatsApp / SMS OTP Dispatch
  app.post('/api/auth/otp/send', async (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    const channel: 'whatsapp' | 'sms' = req.body?.channel === 'whatsapp' ? 'whatsapp' : 'sms';
    if (!phone) {
      res.status(400).json({ error: 'Enter a valid mobile number with country code (for example, +91 9876543210).' });
      return;
    }

    const now = Date.now();
    const code = String(crypto.randomInt(100000, 1000000));
    otpChallenges.set(phone, {
      phone,
      channel,
      codeHash: hashOtp(phone, code),
      expiresAt: now + 5 * 60 * 1000,
      attempts: 0,
      lastSentAt: now,
    });

    const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
    const twilioWaFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();
    const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

    if (channel === 'whatsapp') {
      // Option A: Meta WhatsApp Cloud API
      if (waToken && waToken.length >= 20 && waPhoneId && /^\d{6,20}$/.test(waPhoneId)) {
        try {
          const waRes = await fetch(
            `https://graph.facebook.com/v20.0/${encodeURIComponent(waPhoneId)}/messages`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${waToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                to: phone.replace(/\D/g, ''),
                type: 'text',
                text: {
                  body: `Your SafeRoute WhatsApp OTP is *${code}*. Valid for 5 minutes. Do not share this code.`,
                },
              }),
            },
          );
          if (!waRes.ok) {
            const errText = await waRes.text();
            console.error('WhatsApp Cloud API error:', errText);
            res.status(502).json({ error: 'WhatsApp OTP could not be delivered. Check number or try SMS.' });
            return;
          }
          res.json({
            ok: true,
            channel: 'whatsapp',
            deliveryMode: 'whatsapp',
            maskedPhone: maskPhone(phone),
            expiresInSec: 300,
          });
          return;
        } catch (err) {
          console.error('WhatsApp Cloud dispatch failed:', err);
          res.status(502).json({ error: 'Could not reach WhatsApp service. Please try again.' });
          return;
        }
      }

      // Option B: Twilio WhatsApp API
      const hasValidTwilioWa = Boolean(
        twilioSid &&
          /^AC[a-f0-9]{32}$/i.test(twilioSid) &&
          twilioToken &&
          twilioToken.length >= 16 &&
          twilioWaFrom &&
          twilioWaFrom.startsWith('whatsapp:+'),
      );
      if (hasValidTwilioWa && twilioSid && twilioToken && twilioWaFrom) {
        try {
          const params = new URLSearchParams({
            To: `whatsapp:${phone}`,
            From: twilioWaFrom,
            Body: `Your SafeRoute WhatsApp OTP is *${code}*. Valid for 5 minutes.`,
          });
          const twRes = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
            {
              method: 'POST',
              headers: {
                Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')}`,
                'Content-Type': 'application/x-www-form-urlencoded',
              },
              body: params.toString(),
            },
          );
          if (!twRes.ok) {
            const errText = await twRes.text();
            console.error('Twilio WhatsApp error:', errText);
            res.status(502).json({ error: 'WhatsApp OTP could not be delivered. Please retry.' });
            return;
          }
          res.json({
            ok: true,
            channel: 'whatsapp',
            deliveryMode: 'whatsapp',
            maskedPhone: maskPhone(phone),
            expiresInSec: 300,
          });
          return;
        } catch (err) {
          console.error('Twilio WhatsApp dispatch failed:', err);
          res.status(502).json({ error: 'Could not reach WhatsApp service. Please retry.' });
          return;
        }
      }

      // Instant WhatsApp preview when live WhatsApp Business credentials are not attached
      res.json({
        ok: true,
        channel: 'whatsapp',
        deliveryMode: 'instant_whatsapp_preview',
        maskedPhone: maskPhone(phone),
        expiresInSec: 300,
        previewCode: code,
      });
      return;
    }

    const hasValidTwilioConfig = Boolean(
      twilioSid &&
        /^AC[a-f0-9]{32}$/i.test(twilioSid) &&
        twilioToken &&
        twilioToken.length >= 16 &&
        twilioFrom &&
        /^\+\d{8,15}$/.test(twilioFrom),
    );

    if (hasValidTwilioConfig && twilioSid && twilioToken && twilioFrom) {
      try {
        const baseHost = new URL(resolveAppBaseUrl(req)).hostname;
        const smsBody = `Your SafeRoute OTP is ${code}.\n\n@${baseHost} #${code}`;
        const params = new URLSearchParams({
          To: phone,
          From: twilioFrom,
          Body: smsBody,
        });
        const twRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params.toString(),
          },
        );
        if (!twRes.ok) {
          const errText = await twRes.text();
          console.error('Twilio SMS error:', errText);
          res.status(502).json({ error: 'SMS could not be sent. Please check your number or SMS settings.' });
          return;
        }
        res.json({
          ok: true,
          channel: 'sms',
          deliveryMode: 'sms',
          maskedPhone: maskPhone(phone),
          expiresInSec: 300,
        });
        return;
      } catch (err) {
        console.error('Twilio dispatch failed:', err);
        res.status(502).json({ error: 'Could not reach SMS service. Please try again.' });
        return;
      }
    }

    // Instant preview dispatch when carrier SMS keys are not configured
    res.json({
      ok: true,
      channel: 'sms',
      deliveryMode: 'instant_preview',
      maskedPhone: maskPhone(phone),
      expiresInSec: 300,
      previewCode: code,
    });
  });

  // Fast Phone / WhatsApp + OTP Verification (single-use timing-safe)
  app.post('/api/auth/otp/verify', (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '') : '';
    const displayNameInput = sanitizeText(req.body?.displayName, 40);
    const avatarColor = /^#[0-9A-Fa-f]{6}$/.test(req.body?.avatarColor || '')
      ? req.body.avatarColor
      : '#138808';
    const deviceType = normalizeDevice(req.body?.deviceType);

    if (!phone || rawCode.length !== 6) {
      res.status(400).json({ error: 'Please enter your mobile number and 6-digit OTP.' });
      return;
    }

    const challenge = otpChallenges.get(phone);
    if (!challenge) {
      res.status(400).json({ error: 'No OTP was found for this number. Tap Send OTP first.' });
      return;
    }
    if (Date.now() > challenge.expiresAt) {
      otpChallenges.delete(phone);
      res.status(400).json({ error: 'This OTP expired. Please ask for a new OTP.' });
      return;
    }
    if (challenge.attempts >= 5) {
      otpChallenges.delete(phone);
      res.status(429).json({ error: 'Too many wrong tries. Please ask for a new OTP.' });
      return;
    }

    challenge.attempts += 1;
    const candidateHash = hashOtp(phone, rawCode);
    const aBuf = Buffer.from(candidateHash);
    const bBuf = Buffer.from(challenge.codeHash);
    if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
      res.status(401).json({ error: 'Wrong OTP. Please check the 6 digits and try again.' });
      return;
    }

    const verifiedProvider: 'whatsapp' | 'phone' =
      challenge.channel === 'whatsapp' ? 'whatsapp' : 'phone';
    const defaultStatusNote =
      verifiedProvider === 'whatsapp'
        ? 'WhatsApp verified • Live map active'
        : 'Phone verified • Live map active';
    const statusNote = sanitizeText(req.body?.statusNote, 80) || defaultStatusNote;

    // Consume OTP immediately so it cannot be replayed
    otpChallenges.delete(phone);

    const existingId = usersByPhone.get(phone);
    let user = existingId ? usersById.get(existingId) : undefined;
    const last4 = phone.slice(-4);

    if (!user) {
      const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
      const resolvedName = displayNameInput.length >= 2 ? displayNameInput : `Mobile ${last4}`;
      const handleBase = resolvedName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || `mobile${last4}`;
      user = {
        id,
        displayName: resolvedName,
        handle: `@${handleBase}`,
        email: '',
        phone,
        avatarColor,
        statusNote,
        deviceType,
        authProvider: verifiedProvider,
        verified: true,
        signedInAt: Date.now(),
      };
      usersById.set(id, user);
      usersByPhone.set(phone, id);
    } else {
      if (displayNameInput.length >= 2) user.displayName = displayNameInput;
      user.deviceType = deviceType;
      user.avatarColor = avatarColor;
      user.statusNote = statusNote;
      user.verified = true;
      user.authProvider = verifiedProvider;
      user.signedInAt = Date.now();
    }

    const token = signToken(user.id);
    setSessionCookie(res, token);
    res.json({ user, token });
  });

  // Google OAuth 2.0 Popup URL Endpoint
  app.get('/api/auth/google/url', (req, res) => {
    const baseUrl = resolveAppBaseUrl(req);
    const redirectUri = `${baseUrl}/auth/google/callback`;
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    const hasValidGoogleOAuth = Boolean(
      clientId &&
        clientId.endsWith('.apps.googleusercontent.com') &&
        clientSecret &&
        clientSecret.length >= 12,
    );

    if (!hasValidGoogleOAuth || !clientId || !clientSecret) {
      res.json({
        configured: false,
        redirectUri,
      });
      return;
    }

    const rawOrigin = typeof req.query.origin === 'string' ? req.query.origin : baseUrl;
    const openerOrigin = isAllowedClientOrigin(rawOrigin) ? rawOrigin : baseUrl;
    const deviceType = normalizeDevice(req.query.device);

    const state = crypto.randomBytes(24).toString('hex');
    oauthStates.set(state, {
      createdAt: Date.now(),
      redirectUri,
      openerOrigin,
      deviceType,
    });

    // Prune stale states older than 10 min
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [k, v] of oauthStates.entries()) {
      if (v.createdAt < cutoff) oauthStates.delete(k);
    }

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
      access_type: 'online',
    });

    res.json({
      configured: true,
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      redirectUri,
    });
  });

  // Google OAuth 2.0 Popup Callback
  app.get(['/auth/google/callback', '/auth/google/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const errParam = typeof req.query.error === 'string' ? req.query.error : '';

    const stateEntry = state ? oauthStates.get(state) : undefined;
    if (state) oauthStates.delete(state);

    if (errParam || !code || !stateEntry || Date.now() - stateEntry.createdAt > 10 * 60 * 1000) {
      res.status(400).send(`<!doctype html><html><body style="font-family:sans-serif;padding:24px;color:#0B1F52;">
        <p>Google Sign-In could not finish. Please close this window and try again.</p>
        <script>
          if (window.opener) {
            window.opener.postMessage({ type: 'SAFEROUTE_GOOGLE_ERROR', error: 'Sign-in cancelled or timed out.' }, '*');
            window.close();
          }
        </script>
      </body></html>`);
      return;
    }

    const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: stateEntry.redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });

      const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string };
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson.error || 'Token exchange failed');
      }

      const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const profile = (await profileRes.json()) as {
        sub?: string;
        name?: string;
        email?: string;
        picture?: string;
      };
      if (!profileRes.ok || !profile.sub) {
        throw new Error('Failed to load Google profile');
      }

      const existingId = usersByGoogleSub.get(profile.sub);
      let user = existingId ? usersById.get(existingId) : undefined;
      const displayName = sanitizeText(profile.name || profile.email?.split('@')[0] || 'Google User', 40);
      const handleBase = displayName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'googleuser';

      if (!user) {
        const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
        user = {
          id,
          displayName,
          handle: `@${handleBase}`,
          email: sanitizeText(profile.email || '', 80),
          avatarUrl: typeof profile.picture === 'string' ? profile.picture : undefined,
          avatarColor: '#0B1F52',
          statusNote: 'Signed in with Google',
          deviceType: stateEntry.deviceType,
          authProvider: 'google',
          verified: true,
          signedInAt: Date.now(),
        };
        usersById.set(id, user);
        usersByGoogleSub.set(profile.sub, id);
      } else {
        user.displayName = displayName;
        user.email = sanitizeText(profile.email || user.email, 80);
        if (typeof profile.picture === 'string') user.avatarUrl = profile.picture;
        user.deviceType = stateEntry.deviceType;
        user.verified = true;
        user.authProvider = 'google';
        user.signedInAt = Date.now();
      }

      const sessionToken = signToken(user.id);
      setSessionCookie(res, sessionToken);

      const safePayload = JSON.stringify({
        type: 'SAFEROUTE_GOOGLE_AUTH',
        token: sessionToken,
        user,
      }).replace(/</g, '\\u003c');

      res.send(`<!doctype html><html><body style="font-family:sans-serif;padding:24px;color:#0B1F52;">
        <p>Signed in! Going back to SafeRoute...</p>
        <script>
          if (window.opener) {
            window.opener.postMessage(${safePayload}, '*');
            window.close();
          } else {
            window.location.href = '/';
          }
        </script>
      </body></html>`);
    } catch (err) {
      console.error('Google OAuth callback error:', err);
      res.status(500).send(`<!doctype html><html><body style="font-family:sans-serif;padding:24px;color:#0B1F52;">
        <p>Could not finish Google Sign-In. Please close this window and try again.</p>
        <script>
          if (window.opener) {
            window.opener.postMessage({ type: 'SAFEROUTE_GOOGLE_ERROR', error: 'Could not verify Google account.' }, '*');
            window.close();
          }
        </script>
      </body></html>`);
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ user: null });
      return;
    }
    res.json({ user });
  });

  app.post('/api/auth/signout', (req, res) => {
    if (!verifyMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const user = getAuthenticatedUser(req);
    if (user) {
      for (const [roomId, room] of roomsPeers.entries()) {
        if (room.has(user.id)) {
          room.delete(user.id);
          broadcastToRoom(roomId, { type: 'peer:leave', peerId: user.id });
        }
      }
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/safety/checkins', (_req, res) => {
    res.json({ checkins: safetyCheckins });
  });

  app.post('/api/safety/checkins', (req, res) => {
    if (!verifyMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const user = getAuthenticatedUser(req);
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const title = sanitizeText(req.body?.title, 60);
    const note = sanitizeText(req.body?.note, 180);
    const category = ['lit_corridor', 'open_venue', 'patrol_post', 'caution_zone'].includes(req.body?.category)
      ? req.body.category
      : 'lit_corridor';

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !title) {
      res.status(400).json({ error: 'Valid coordinates and advisory title are required.' });
      return;
    }

    const record: SafetyCheckinRecord = {
      id: `chk_${crypto.randomBytes(5).toString('hex')}`,
      authorName: user?.displayName || sanitizeText(req.body?.authorName, 30) || 'Public Terminal',
      authorHandle: user?.handle || '@public_live',
      lat,
      lng,
      category,
      title,
      note: note || 'Submitted live via SafeRoute.',
      createdAt: Date.now(),
    };

    safetyCheckins.unshift(record);
    if (safetyCheckins.length > 40) safetyCheckins.pop();

    broadcastAll({ type: 'checkin:new', checkin: record });
    res.status(201).json({ checkin: record });
  });

  // Fast ChatGPT-style conversational Hindi/English voice companion (SSE stream)
  app.post('/api/assistant/chat', async (req, res) => {
    if (!verifyMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini voice guide needs GEMINI_API_KEY configured in Secrets.',
      });
      return;
    }

    const message = sanitizeText(req.body?.message, 600);
    if (!message) {
      res.status(400).json({ error: 'Please type or speak a question first.' });
      return;
    }

    const lang = req.body?.lang === 'hi' ? 'hi' : 'en';
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    const contents: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];

    for (const item of rawHistory) {
      if (!item || typeof item !== 'object') continue;
      const role = item.role === 'assistant' || item.role === 'model' ? 'model' : 'user';
      const text = sanitizeText(item.text, 500);
      if (text) {
        contents.push({ role, parts: [{ text }] });
      }
    }

    // Build compact context strictly from user-entered route labels & app state
    const ctx = req.body?.routeContext && typeof req.body.routeContext === 'object' ? req.body.routeContext : null;
    let contextLine = '';
    if (ctx) {
      const originLabel = sanitizeText(ctx.originLabel, 80);
      const destLabel = sanitizeText(ctx.destLabel, 80);
      const routeLabel = sanitizeText(ctx.routeLabel, 60);
      const summary = sanitizeText(ctx.summary, 60);
      const mode = sanitizeText(ctx.travelMode, 16);
      const rawSteps = Array.isArray(ctx.steps) ? ctx.steps.slice(0, 6) : [];
      const stepsText = rawSteps
        .map((s: unknown, i: number) => {
          if (!s || typeof s !== 'object') return '';
          const inst = sanitizeText((s as any).instruction, 120);
          const dist = sanitizeText((s as any).distanceText, 24);
          return inst ? `${i + 1}. ${inst}${dist ? ` (${dist})` : ''}` : '';
        })
        .filter(Boolean)
        .join(' | ');
      if (originLabel || destLabel || stepsText) {
        contextLine = `\n[Live user trip context: Start="${originLabel || 'Not set'}", Destination="${destLabel || 'Not set'}", Mode="${mode || 'WALKING'}", SelectedRoute="${routeLabel || 'None'}", Summary="${summary || ''}", Steps="${stepsText}"]`;
      }
    }

    contents.push({
      role: 'user',
      parts: [{ text: contextLine ? `${message}${contextLine}` : message }],
    });

    const systemInstruction =
      lang === 'hi'
        ? [
            'Tum SafeRoute Sathi ho — ek behad tez, samajhdar, asli insaan jaisa dost jo poori SafeRoute website ko voice aur chat se control karta hai.',
            'Jab bhi user koi website ka kaam bole (jaise route dikhana, satellite view/traffic on karna, full map kholna, police/hospital dhoondhna, language Hindi/English badalna, WhatsApp OTP login kholna, share link copy karna, ya road safety note add karna), turant sahi tool call karo aur chhote natural Hindi shabdon mein confirm karo.',
            'Bilkul aam bolchal ki human Hindi/Hinglish mein 1-3 chhote crisp sentences mein jawab do. Koi markdown, asterisk (*), ya bullet-list nahi.',
          ].join(' ')
        : [
            'You are SafeRoute Sathi — an ultra-fast, warm, human-sounding walking & travel guide who can control the entire SafeRoute website directly via tools.',
            'Whenever the user asks to perform an action on the website (find a route, toggle satellite/traffic/fullscreen/live GPS, search nearby police/hospitals/transit/24x7 spots, switch tabs or sections, switch language EN/HI, open WhatsApp/SMS Sign In, copy share link, or post a safety note), invoke the matching tool immediately and confirm briefly in natural spoken style.',
            'Respond in 1 to 3 crisp conversational sentences matching the user’s language (Hindi, Hinglish, or English). Zero markdown, zero asterisks.',
          ].join(' ');

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    try {
      const responseStream = await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ functionDeclarations: SITE_CONTROL_TOOLS }],
        },
      });

      let assembled = '';
      const modelParts: Part[] = [];
      const collectedCalls: { id?: string; name: string; args: Record<string, unknown> }[] = [];

      for await (const chunk of responseStream) {
        if (abortController.signal.aborted) break;

        const parts = chunk.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (part.functionCall || (part as any).thoughtSignature) {
              modelParts.push(part);
            }
          }
        }

        const fCalls = chunk.functionCalls;
        if (Array.isArray(fCalls)) {
          for (const fc of fCalls) {
            const name = fc.name || '';
            const args = (fc.args || {}) as Record<string, unknown>;
            collectedCalls.push({ id: fc.id, name, args });
            const validated = validateSiteAction(name, args);
            if (validated) {
              res.write(`data: ${JSON.stringify({ action: validated })}\n\n`);
            }
          }
        }

        const delta = chunk.text;
        if (delta) {
          assembled += delta;
          res.write(`data: ${JSON.stringify({ delta })}\n\n`);
        }
      }

      // If Gemini executed website tool(s) without returning spoken confirmation text yet, stream a crisp confirmation turn
      if (!abortController.signal.aborted && collectedCalls.length > 0 && !assembled.trim()) {
        const safeModelParts =
          modelParts.length > 0
            ? modelParts
            : collectedCalls.map((c) => ({
                functionCall: { id: c.id, name: c.name, args: c.args },
              }));
        const functionResponseParts: Part[] = collectedCalls.map((c) => ({
          functionResponse: {
            id: c.id,
            name: c.name,
            response: { ok: true, applied: true },
          },
        }));

        const followUpStream = await ai.models.generateContentStream({
          model: 'gemini-4-hydrogen',
          contents: [
            ...contents,
            { role: 'model', parts: safeModelParts },
            { role: 'user', parts: functionResponseParts },
          ],
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ functionDeclarations: SITE_CONTROL_TOOLS }],
          },
        });

        for await (const chunk of followUpStream) {
          if (abortController.signal.aborted) break;
          const delta = chunk.text;
          if (delta) {
            res.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
        }
      }

      if (!abortController.signal.aborted) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed.';
      console.error('Gemini assistant chat error:', msg);
      if (!abortController.signal.aborted) {
        res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
        res.end();
      }
    }
  });

  // Real-time streaming raw PCM TTS (starts playing sub-second via AudioContext, no waiting for full WAV!)
  app.post('/api/assistant/tts-stream', async (req, res) => {
    if (!verifyMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini TTS requires GEMINI_API_KEY.' });
      return;
    }

    const text = sanitizeText(req.body?.text, 600);
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech.' });
      return;
    }

    const lang = req.body?.lang === 'hi' ? 'hi' : 'en';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    try {
      const responseStream = await ai.models.generateContentStream({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style:
                    lang === 'hi'
                      ? 'Natural, warm, expressive real human conversational Hindi voice with friendly everyday rhythm'
                      : 'Natural, warm, expressive real human conversational voice with calm everyday rhythm',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      for await (const chunk of responseStream) {
        if (abortController.signal.aborted) break;
        const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (data) {
          res.write(`data: ${JSON.stringify({ audio: data })}\n\n`);
        }
      }

      if (!abortController.signal.aborted) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Streaming speech synthesis failed.';
      console.error('Gemini TTS stream error:', msg);
      if (!abortController.signal.aborted) {
        res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
        res.end();
      }
    }
  });

  // Unary WAV TTS (kept for quick single-clip button replays)
  app.post('/api/assistant/tts', async (req, res) => {
    if (!verifyMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini TTS requires GEMINI_API_KEY.' });
      return;
    }

    const text = sanitizeText(req.body?.text, 600);
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech.' });
      return;
    }

    const lang = req.body?.lang === 'hi' ? 'hi' : 'en';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style:
                    lang === 'hi'
                      ? 'Natural, warm, expressive real human conversational Hindi speaker'
                      : 'Natural, warm, expressive real human conversational speaker',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio returned by voice engine.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speech synthesis failed.';
      console.error('Gemini TTS error:', msg);
      res.status(502).json({ error: msg });
    }
  });

  // Real-time Gemini Live (gemini-3.8-live) bidirectional audio WebSocket bridge (/ws/voice)
  voiceWss.on('connection', async (clientWs, req) => {
    const ai = getGeminiClient();
    if (!ai) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          error: 'Live voice call needs GEMINI_API_KEY configured in Secrets.',
        }),
      );
      clientWs.close();
      return;
    }

    const url = new URL(req.url || '/ws/voice', `http://${req.headers.host || 'localhost'}`);
    const lang = url.searchParams.get('lang') === 'hi' ? 'hi' : 'en';
    const tripSummary = sanitizeText(url.searchParams.get('trip') || '', 320);

    const baseInstruction =
      lang === 'hi'
        ? 'Tum SafeRoute Sathi ho — ek behad real, tez aur samajhdar insaan jaisa dost jo call par poori SafeRoute website control kar sakta hai. Bilkul natural bolchal ki Hindi (ya Hinglish) mein chhote seedhe jawab do. Jab bhi user route, satellite/traffic, full map, police/hospital, live GPS, language change, WhatsApp login, share link ya road note bole, turant sahi tool call karke action karo aur seedha batao.'
        : 'You are SafeRoute Sathi — a real, calm, quick-thinking human companion on a live call who controls the entire SafeRoute website. Speak naturally in short sentences matching Hindi, Hinglish, or English. Whenever the caller asks to find a route, toggle satellite/traffic/fullscreen/GPS, find nearby police/hospitals, switch language/tabs, open WhatsApp Sign-In, copy share link, or add a safety note, call the matching tool right away.';

    const liveSystemInstruction = tripSummary
      ? `${baseInstruction} Active user trip context: ${tripSummary}`
      : baseInstruction;

    let closed = false;
    let session: Awaited<ReturnType<typeof ai.live.connect>> | null = null;

    const sessionPromise = ai.live
      .connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
          tools: [{ functionDeclarations: SITE_CONTROL_TOOLS }],
          systemInstruction: liveSystemInstruction,
        },
        callbacks: {
          onopen: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                }),
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                }),
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ type: 'audio', data: part.inlineData.data }));
              }
            }
            const toolCalls = message.toolCall?.functionCalls;
            if (Array.isArray(toolCalls) && toolCalls.length > 0) {
              const responses: { id?: string; name?: string; response: Record<string, unknown> }[] = [];
              for (const call of toolCalls) {
                const validated = validateSiteAction(
                  call.name || '',
                  (call.args || {}) as Record<string, unknown>,
                );
                if (validated) {
                  clientWs.send(JSON.stringify({ type: 'action', action: validated }));
                }
                responses.push({
                  id: call.id,
                  name: call.name,
                  response: validated
                    ? { ok: true, applied: validated.type }
                    : { ok: false, error: 'Unsupported action arguments' },
                });
              }
              void sessionPromise.then((activeSession) => {
                if (activeSession && !closed) {
                  activeSession.sendToolResponse({ functionResponses: responses });
                }
              });
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turn_complete' }));
            }
          },
          onerror: (ev: any) => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  error: ev?.message || 'Live voice session hit an error.',
                }),
              );
            }
          },
          onclose: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      })
      .then((s) => {
        session = s;
        if (closed) {
          s.close();
        }
        return s;
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Could not open live voice connection.';
        console.error('Gemini Live connect error:', msg);
        if (!closed && clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(JSON.stringify({ type: 'error', error: msg }));
          clientWs.close();
        }
        return null;
      });

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());
        const activeSession = await sessionPromise;
        if (!activeSession || closed) return;

        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          activeSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string') {
          const clean = sanitizeText(msg.text, 600);
          if (clean) {
            activeSession.sendRealtimeInput({ text: clean });
          }
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      closed = true;
      session?.close();
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SafeRoute server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SafeRoute server:', err);
  process.exit(1);
});
