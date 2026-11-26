import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'gallery-store.json');

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path configuration');
}

interface StoredMoment {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  hint: string;
  aspectRatio: 'portrait' | 'landscape' | 'square';
  orderIndex: number;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredSong {
  id: string;
  title: string;
  artist: string;
  audioUrl: string;
  isActive: boolean;
  isPublic: boolean;
  orderIndex: number;
  createdAt: string;
  updatedAt: string;
}

interface StoredSettings {
  heroTitle: string;
  heroSubtitle: string;
  fianceeName: string;
  signature: string;
  updatedAt: string;
}

interface StoredCloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
  folder: string;
  updatedAt: string;
}

interface StoreData {
  adminPasswordHash: string | null;
  moments: StoredMoment[];
  songs: StoredSong[];
  settings: StoredSettings;
  cloudinaryConfig: StoredCloudinaryConfig;
}

const DEFAULT_STORE: StoreData = {
  adminPasswordHash: null,
  moments: [],
  songs: [],
  settings: {
    fianceeName: 'يا أجمل حكاياتي',
    heroTitle: 'كل لحظة معكِ تُكتب في القلب',
    heroSubtitle: 'المسي أي صورة أو اقتربي منها… لتقرئي ما لم أقله بصوتٍ عالٍ.',
    signature: 'لكِ وحدكِ، للأبد',
    updatedAt: new Date().toISOString(),
  },
  cloudinaryConfig: {
    cloudName: '',
    uploadPreset: '',
    folder: 'our-story',
    updatedAt: new Date().toISOString(),
  },
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStore(): StoreData {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    writeStore(DEFAULT_STORE);
    return structuredClone(DEFAULT_STORE);
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      adminPasswordHash: typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
      moments: Array.isArray(parsed.moments) ? parsed.moments : [],
      songs: Array.isArray(parsed.songs) ? parsed.songs : [],
      settings: parsed.settings
        ? { ...DEFAULT_STORE.settings, ...parsed.settings }
        : structuredClone(DEFAULT_STORE.settings),
      cloudinaryConfig: parsed.cloudinaryConfig
        ? { ...DEFAULT_STORE.cloudinaryConfig, ...parsed.cloudinaryConfig }
        : structuredClone(DEFAULT_STORE.cloudinaryConfig),
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

function writeStore(data: StoreData): void {
  ensureDataDir();
  const tmpPath = path.resolve(DATA_DIR, `gallery-store.${process.pid}.${Date.now()}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp store path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function getEnvPasscode(): string {
  return process.env.ADMIN_PASSCODE ? process.env.ADMIN_PASSCODE.trim() : '';
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function verifyConstantTimeString(input: string, target: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(target).digest();
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  role: 'admin';
  exp: number;
  nonce: string;
}

function signSessionToken(): string {
  const payload: TokenPayload = {
    role: 'admin',
    exp: Date.now() + 24 * 60 * 60 * 1000,
    nonce: crypto.randomBytes(16).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as TokenPayload;
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'غير مصرح. يرجى تسجيل الدخول أولاً.' });
    return;
  }
  next();
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

// Simple in-memory login rate limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 15) return false;
  entry.count += 1;
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Public gallery endpoint (excludes private cloudinaryConfig & adminPasswordHash)
  app.get('/api/gallery', (_req, res) => {
    const store = readStore();
    const publicMoments = store.moments
      .filter((m) => m.isPublic)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    const publicSongs = store.songs
      .filter((s) => s.isPublic)
      .sort((a, b) => a.orderIndex - b.orderIndex);

    res.json({
      moments: publicMoments,
      songs: publicSongs,
      settings: store.settings,
    });
  });

  // Admin auth status
  app.get('/api/admin/status', (req, res) => {
    const store = readStore();
    const envPasscodeActive = getEnvPasscode().length > 0;
    const needsSetup = !envPasscodeActive && !store.adminPasswordHash;
    const authenticated = verifySessionToken(extractBearerToken(req));
    res.json({ needsSetup, envPasscodeActive, authenticated });
  });

  // One-time first-run setup (locks permanently once claimed or if ADMIN_PASSCODE env is set)
  app.post('/api/admin/setup', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'محاولات كثيرة جداً. انتظر قليلاً ثم أعد المحاولة.' });
      return;
    }

    const store = readStore();
    if (getEnvPasscode().length > 0 || store.adminPasswordHash) {
      res.status(409).json({ error: 'تم إعداد كلمة المرور مسبقاً.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون بين 4 و 128 حرفاً.' });
      return;
    }

    store.adminPasswordHash = hashPassword(password);
    writeStore(store);

    const token = signSessionToken();
    res.json({ token });
  });

  // Admin password login
  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'محاولات كثيرة جداً. انتظر قليلاً ثم أعد المحاولة.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password || password.length > 128) {
      res.status(400).json({ error: 'يرجى إدخال كلمة المرور.' });
      return;
    }

    const envPasscode = getEnvPasscode();
    const store = readStore();

    let valid = false;
    if (envPasscode.length > 0) {
      valid = verifyConstantTimeString(password, envPasscode);
    } else if (store.adminPasswordHash) {
      valid = verifyScryptPassword(password, store.adminPasswordHash);
    } else {
      res.status(400).json({ error: 'يرجى إعداد كلمة مرور لوحة التحكم أولاً.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
      return;
    }

    const token = signSessionToken();
    res.json({ token });
  });

  // Change password (when authenticated & not overridden by ADMIN_PASSCODE env)
  app.post('/api/admin/change-password', requireAdmin, (req, res) => {
    if (getEnvPasscode().length > 0) {
      res.status(400).json({ error: 'كلمة المرور مضبوطة حالياً عبر متغير البيئة ADMIN_PASSCODE.' });
      return;
    }
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (newPassword.length < 4 || newPassword.length > 128) {
      res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون بين 4 و 128 حرفاً.' });
      return;
    }
    const store = readStore();
    store.adminPasswordHash = hashPassword(newPassword);
    writeStore(store);
    res.json({ ok: true });
  });

  // Full admin state (moments including hidden, songs, settings, private cloudinaryConfig)
  app.get('/api/admin/state', requireAdmin, (_req, res) => {
    const store = readStore();
    res.json({
      moments: [...store.moments].sort((a, b) => a.orderIndex - b.orderIndex),
      songs: [...store.songs].sort((a, b) => a.orderIndex - b.orderIndex),
      settings: store.settings,
      cloudinaryConfig: store.cloudinaryConfig,
    });
  });

  // Save Cloudinary config
  app.put('/api/admin/cloudinary', requireAdmin, (req, res) => {
    const cloudName = typeof req.body?.cloudName === 'string' ? req.body.cloudName.trim().slice(0, 120) : '';
    const uploadPreset =
      typeof req.body?.uploadPreset === 'string' ? req.body.uploadPreset.trim().slice(0, 120) : '';
    const folder = typeof req.body?.folder === 'string' ? req.body.folder.trim().slice(0, 120) : 'our-story';

    if (!cloudName || !uploadPreset) {
      res.status(400).json({ error: 'يرجى إدخال Cloud Name و Upload Preset.' });
      return;
    }

    const store = readStore();
    store.cloudinaryConfig = {
      cloudName,
      uploadPreset,
      folder: folder || 'our-story',
      updatedAt: new Date().toISOString(),
    };
    writeStore(store);
    res.json({ cloudinaryConfig: store.cloudinaryConfig });
  });

  // Save site settings
  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const heroTitle =
      typeof req.body?.heroTitle === 'string' ? req.body.heroTitle.trim().slice(0, 160) : '';
    const heroSubtitle =
      typeof req.body?.heroSubtitle === 'string' ? req.body.heroSubtitle.trim().slice(0, 400) : '';
    const fianceeName =
      typeof req.body?.fianceeName === 'string' ? req.body.fianceeName.trim().slice(0, 80) : '';
    const signature =
      typeof req.body?.signature === 'string' ? req.body.signature.trim().slice(0, 80) : '';

    if (!heroTitle) {
      res.status(400).json({ error: 'العنوان الرئيسي مطلوب.' });
      return;
    }

    const store = readStore();
    store.settings = {
      heroTitle,
      heroSubtitle,
      fianceeName,
      signature,
      updatedAt: new Date().toISOString(),
    };
    writeStore(store);
    res.json({ settings: store.settings });
  });

  // Create moment
  app.post('/api/admin/moments', requireAdmin, (req, res) => {
    const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim().slice(0, 1000) : '';
    const mediaType = req.body?.mediaType === 'video' ? 'video' : 'image';
    const aspectRatio =
      req.body?.aspectRatio === 'landscape' || req.body?.aspectRatio === 'square'
        ? req.body.aspectRatio
        : 'portrait';
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 1000) : '';
    const hint = typeof req.body?.hint === 'string' ? req.body.hint.trim().slice(0, 120) : '';

    if (!mediaUrl || !isSafeHttpUrl(mediaUrl)) {
      res.status(400).json({ error: 'رابط الصورة أو الفيديو غير صالح.' });
      return;
    }

    const store = readStore();
    const maxOrder = store.moments.reduce((max, m) => Math.max(max, m.orderIndex), -1);
    const now = new Date().toISOString();
    const newMoment: StoredMoment = {
      id: `moment_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      mediaUrl,
      mediaType,
      caption,
      hint,
      aspectRatio,
      orderIndex: maxOrder + 1,
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    };

    store.moments.push(newMoment);
    writeStore(store);
    res.status(201).json({ moment: newMoment });
  });

  // Update moment
  app.put('/api/admin/moments/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'معرف غير صالح.' });
      return;
    }

    const store = readStore();
    const idx = store.moments.findIndex((m) => m.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'العنصر غير موجود.' });
      return;
    }

    const current = store.moments[idx];
    const nextCaption =
      typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 1000) : current.caption;
    const nextHint =
      typeof req.body?.hint === 'string' ? req.body.hint.trim().slice(0, 120) : current.hint;
    const nextAspect =
      req.body?.aspectRatio === 'portrait' ||
      req.body?.aspectRatio === 'landscape' ||
      req.body?.aspectRatio === 'square'
        ? req.body.aspectRatio
        : current.aspectRatio;
    const nextPublic =
      typeof req.body?.isPublic === 'boolean' ? req.body.isPublic : current.isPublic;

    store.moments[idx] = {
      ...current,
      caption: nextCaption,
      hint: nextHint,
      aspectRatio: nextAspect,
      isPublic: nextPublic,
      updatedAt: new Date().toISOString(),
    };
    writeStore(store);
    res.json({ moment: store.moments[idx] });
  });

  // Reorder moments
  app.post('/api/admin/moments/reorder', requireAdmin, (req, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    const store = readStore();
    const now = new Date().toISOString();

    const idToOrder = new Map<string, number>();
    orderedIds.forEach((id: unknown, idx: number) => {
      if (typeof id === 'string' && isValidId(id)) {
        idToOrder.set(id, idx);
      }
    });

    store.moments = store.moments
      .map((m) =>
        idToOrder.has(m.id)
          ? { ...m, orderIndex: idToOrder.get(m.id)!, updatedAt: now }
          : m
      )
      .sort((a, b) => a.orderIndex - b.orderIndex);

    writeStore(store);
    res.json({ moments: store.moments });
  });

  // Delete moment
  app.delete('/api/admin/moments/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'معرف غير صالح.' });
      return;
    }

    const store = readStore();
    store.moments = store.moments.filter((m) => m.id !== id);
    writeStore(store);
    res.json({ ok: true });
  });

  // Create song
  app.post('/api/admin/songs', requireAdmin, (req, res) => {
    const audioUrl = typeof req.body?.audioUrl === 'string' ? req.body.audioUrl.trim().slice(0, 1000) : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 160) : '';
    const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim().slice(0, 120) : '';

    if (!audioUrl || !isSafeHttpUrl(audioUrl)) {
      res.status(400).json({ error: 'رابط الأغنية غير صالح.' });
      return;
    }
    if (!title) {
      res.status(400).json({ error: 'اسم الأغنية مطلوب.' });
      return;
    }

    const store = readStore();
    const maxOrder = store.songs.reduce((max, s) => Math.max(max, s.orderIndex), -1);
    const now = new Date().toISOString();
    const newSong: StoredSong = {
      id: `song_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      artist,
      audioUrl,
      isActive: store.songs.length === 0,
      isPublic: true,
      orderIndex: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    };

    store.songs.push(newSong);
    writeStore(store);
    res.status(201).json({ song: newSong });
  });

  // Activate a song
  app.post('/api/admin/songs/:id/activate', requireAdmin, (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'معرف غير صالح.' });
      return;
    }

    const store = readStore();
    const exists = store.songs.some((s) => s.id === id);
    if (!exists) {
      res.status(404).json({ error: 'الأغنية غير موجودة.' });
      return;
    }

    const now = new Date().toISOString();
    store.songs = store.songs.map((s) => ({
      ...s,
      isActive: s.id === id,
      updatedAt: now,
    }));
    writeStore(store);
    res.json({ songs: store.songs });
  });

  // Delete song
  app.delete('/api/admin/songs/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'معرف غير صالح.' });
      return;
    }

    const store = readStore();
    const remaining = store.songs.filter((s) => s.id !== id);
    if (remaining.length > 0 && !remaining.some((s) => s.isActive)) {
      remaining[0].isActive = true;
    }
    store.songs = remaining;
    writeStore(store);
    res.json({ ok: true });
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
