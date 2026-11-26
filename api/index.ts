import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

interface FirestoreEndpointConfig {
  projectId: string;
  apiKey: string;
  docRootPath: string;
  baseUrl: string;
}

let cachedConfig: FirestoreEndpointConfig | null = null;

function getFirestoreConfig(): FirestoreEndpointConfig {
  if (cachedConfig) return cachedConfig;

  let parsed: FirebaseAppletConfig | null = null;
  try {
    const require = createRequire(import.meta.url);
    parsed = require('../firebase-applet-config.json') as FirebaseAppletConfig;
  } catch {
    // Fallback to filesystem lookup
  }

  if (!parsed) {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(currentDir, '../firebase-applet-config.json'),
      path.resolve(currentDir, 'firebase-applet-config.json'),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as FirebaseAppletConfig;
        break;
      }
    }
  }

  if (!parsed?.projectId || !parsed?.apiKey) {
    throw new Error('firebase-applet-config.json not found or invalid');
  }

  const databaseId = parsed.firestoreDatabaseId || '(default)';
  const docRootPath = `projects/${parsed.projectId}/databases/${databaseId}/documents`;
  cachedConfig = {
    projectId: parsed.projectId,
    apiKey: parsed.apiKey,
    docRootPath,
    baseUrl: `https://firestore.googleapis.com/v1/${docRootPath}`,
  };
  return cachedConfig;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null };

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

interface BatchWriteSpec {
  relativePath: string;
  fields: Record<string, FirestoreValue>;
  serverTimeFields?: string[];
  exists?: boolean;
}

const strVal = (v: string): FirestoreValue => ({ stringValue: v });
const numVal = (v: number): FirestoreValue =>
  Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
const boolVal = (v: boolean): FirestoreValue => ({ booleanValue: v });
const tsVal = (v: string): FirestoreValue => ({ timestampValue: v });

function readStr(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = ''): string {
  const val = fields?.[key];
  if (val && 'stringValue' in val) return val.stringValue;
  return fallback;
}

function readNum(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = 0): number {
  const val = fields?.[key];
  if (!val) return fallback;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  return fallback;
}

function readBool(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = false): boolean {
  const val = fields?.[key];
  if (val && 'booleanValue' in val) return val.booleanValue;
  return fallback;
}

function readTs(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = ''): string {
  const val = fields?.[key];
  if (val && 'timestampValue' in val) return val.timestampValue;
  return fallback;
}

function docIdFromName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

async function firestoreGet(relativePath: string): Promise<FirestoreDocument | null> {
  const { baseUrl, apiKey } = getFirestoreConfig();
  const url = `${baseUrl}/${relativePath}?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Firestore GET ${relativePath} failed (${res.status}): ${text}`);
  }
  return JSON.parse(text) as FirestoreDocument;
}

async function firestoreListPublicActive(collectionId: string): Promise<FirestoreDocument[]> {
  const { baseUrl, apiKey } = getFirestoreConfig();
  const url = `${baseUrl}:runQuery?key=${encodeURIComponent(apiKey)}`;
  const body = {
    structuredQuery: {
      from: [{ collectionId }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            {
              fieldFilter: {
                field: { fieldPath: 'isPublic' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
            {
              fieldFilter: {
                field: { fieldPath: 'isDeleted' },
                op: 'EQUAL',
                value: { booleanValue: false },
              },
            },
          ],
        },
      },
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Firestore runQuery ${collectionId} failed (${res.status}): ${text}`);
  }
  const rows = JSON.parse(text) as Array<{ document?: FirestoreDocument }>;
  return rows.filter((r) => Boolean(r.document)).map((r) => r.document!);
}

async function firestoreCommit(writes: BatchWriteSpec[]): Promise<void> {
  const { baseUrl, docRootPath, apiKey } = getFirestoreConfig();
  const url = `${baseUrl}:commit?key=${encodeURIComponent(apiKey)}`;
  const payload = {
    writes: writes.map((w) => {
      const entry: Record<string, unknown> = {
        update: {
          name: `${docRootPath}/${w.relativePath}`,
          fields: w.fields,
        },
      };
      if (typeof w.exists === 'boolean') {
        entry.currentDocument = { exists: w.exists };
      }
      if (w.serverTimeFields && w.serverTimeFields.length > 0) {
        entry.updateTransforms = w.serverTimeFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        }));
      }
      return entry;
    }),
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Firestore commit failed (${res.status}): ${text}`);
  }
}

export interface StoredMoment {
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

export interface StoredSong {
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

export interface StoredSettings {
  heroTitle: string;
  heroSubtitle: string;
  fianceeName: string;
  signature: string;
  updatedAt: string;
}

export interface StoredCloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
  folder: string;
  updatedAt: string;
}

const DEFAULT_SETTINGS: StoredSettings = {
  fianceeName: 'يا أجمل حكاياتي',
  heroTitle: 'كل لحظة معكِ تُكتب في القلب',
  heroSubtitle: 'المسي أي صورة أو اقتربي منها… لتقرئي ما لم أقله بصوتٍ عالٍ.',
  signature: 'لكِ وحدكِ، للأبد',
  updatedAt: new Date().toISOString(),
};

const DEFAULT_CLOUDINARY: StoredCloudinaryConfig = {
  cloudName: '',
  uploadPreset: '',
  folder: 'our-story',
  updatedAt: new Date().toISOString(),
};

interface SessionSecrets {
  writeProof: string;
  encKeyHex: string;
}

interface AuthedRequest extends Request {
  adminSecrets?: SessionSecrets;
}

function derivePasswordSecrets(password: string, authSalt: string) {
  const authHash = crypto.scryptSync(password, `${authSalt}:auth`, 64).toString('hex');
  const writeProof = crypto.scryptSync(password, `${authSalt}:write`, 32).toString('hex');
  const proofHash = crypto
    .createHash('sha256')
    .update(writeProof, 'utf8')
    .digest('hex')
    .toLowerCase();
  const encKeyHex = crypto.scryptSync(password, `${authSalt}:enc`, 32).toString('hex');
  return { authHash, writeProof, proofHash, encKeyHex };
}

function verifyScryptHex(derivedHex: string, expectedHex: string): boolean {
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function aesEncryptJson(obj: unknown, keyHex: string): string {
  const key = Buffer.from(keyHex, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function aesDecryptJson<T>(payload: string, keyHex: string): T | null {
  try {
    const parts = payload.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = Buffer.from(keyHex, 'hex');
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as T;
  } catch {
    return null;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex').toLowerCase();
}

function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  const token = authHeader.slice(7).trim();
  return /^[a-fA-F0-9]{64}$/.test(token) ? token : undefined;
}

async function resolveSession(token: string | undefined): Promise<SessionSecrets | null> {
  if (!token) return null;
  const sessionId = sha256Hex(token);
  const doc = await firestoreGet(`adminSessions/${sessionId}`);
  if (!doc?.fields) return null;
  const expiresAt = readNum(doc.fields, 'expiresAt', 0);
  if (expiresAt <= Date.now()) return null;
  const encryptedSecrets = readStr(doc.fields, 'encryptedSecrets');
  if (!encryptedSecrets) return null;
  return aesDecryptJson<SessionSecrets>(encryptedSecrets, sessionId);
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    const secrets = await resolveSession(token);
    if (!secrets) {
      res.status(401).json({ error: 'غير مصرح. يرجى تسجيل الدخول أولاً.' });
      return;
    }
    req.adminSecrets = secrets;
    next();
  } catch (err) {
    console.error('Admin session verification error:', err);
    res.status(500).json({ error: 'تعذر التحقق من الجلسة.' });
  }
}

function makeTicketSpec(writeProof: string): { ticketId: string; ticketWrite: BatchWriteSpec } {
  const ticketId = `t_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  return {
    ticketId,
    ticketWrite: {
      relativePath: `_writeTickets/${ticketId}`,
      fields: {
        proof: strVal(writeProof),
      },
      serverTimeFields: ['createdAt'],
      exists: false,
    },
  };
}

async function createSessionWithTicket(secrets: SessionSecrets): Promise<string> {
  const sessionToken = crypto.randomBytes(32).toString('hex');
  const sessionId = sha256Hex(sessionToken);
  const encryptedSecrets = aesEncryptJson(secrets, sessionId);
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const { ticketId, ticketWrite } = makeTicketSpec(secrets.writeProof);

  await firestoreCommit([
    ticketWrite,
    {
      relativePath: `adminSessions/${sessionId}`,
      fields: {
        encryptedSecrets: strVal(encryptedSecrets),
        expiresAt: numVal(expiresAt),
        ticketId: strVal(ticketId),
      },
      serverTimeFields: ['createdAt'],
      exists: false,
    },
  ]);

  return sessionToken;
}

function docToMoment(doc: FirestoreDocument): StoredMoment {
  const f = doc.fields;
  const mediaType = readStr(f, 'mediaType') === 'video' ? 'video' : 'image';
  const rawAspect = readStr(f, 'aspectRatio');
  const aspectRatio =
    rawAspect === 'landscape' || rawAspect === 'square' ? rawAspect : 'portrait';
  return {
    id: docIdFromName(doc.name),
    mediaUrl: readStr(f, 'mediaUrl'),
    mediaType,
    caption: readStr(f, 'caption'),
    hint: readStr(f, 'hint'),
    aspectRatio,
    orderIndex: readNum(f, 'orderIndex', 0),
    isPublic: readBool(f, 'isPublic', true),
    createdAt: readTs(f, 'createdAt'),
    updatedAt: readTs(f, 'updatedAt'),
  };
}

function docToSong(doc: FirestoreDocument): StoredSong {
  const f = doc.fields;
  return {
    id: docIdFromName(doc.name),
    title: readStr(f, 'title'),
    artist: readStr(f, 'artist'),
    audioUrl: readStr(f, 'audioUrl'),
    isActive: readBool(f, 'isActive', false),
    isPublic: readBool(f, 'isPublic', true),
    orderIndex: readNum(f, 'orderIndex', 0),
    createdAt: readTs(f, 'createdAt'),
    updatedAt: readTs(f, 'updatedAt'),
  };
}

async function fetchSettings(): Promise<StoredSettings> {
  const doc = await firestoreGet('siteSettings/public');
  if (!doc?.fields) return { ...DEFAULT_SETTINGS };
  return {
    fianceeName: readStr(doc.fields, 'fianceeName', DEFAULT_SETTINGS.fianceeName),
    heroTitle: readStr(doc.fields, 'heroTitle', DEFAULT_SETTINGS.heroTitle),
    heroSubtitle: readStr(doc.fields, 'heroSubtitle', DEFAULT_SETTINGS.heroSubtitle),
    signature: readStr(doc.fields, 'signature', DEFAULT_SETTINGS.signature),
    updatedAt: readTs(doc.fields, 'updatedAt', DEFAULT_SETTINGS.updatedAt),
  };
}

async function fetchCloudinaryConfig(encKeyHex: string): Promise<StoredCloudinaryConfig> {
  const doc = await firestoreGet('adminConfig/cloudinary');
  if (!doc?.fields) return { ...DEFAULT_CLOUDINARY };
  const encryptedPayload = readStr(doc.fields, 'encryptedPayload');
  if (!encryptedPayload) return { ...DEFAULT_CLOUDINARY };
  const decrypted = aesDecryptJson<StoredCloudinaryConfig>(encryptedPayload, encKeyHex);
  if (!decrypted) return { ...DEFAULT_CLOUDINARY };
  return {
    cloudName: decrypted.cloudName || '',
    uploadPreset: decrypted.uploadPreset || '',
    folder: decrypted.folder || 'our-story',
    updatedAt: readTs(doc.fields, 'updatedAt', DEFAULT_CLOUDINARY.updatedAt),
  };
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
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(id)
  );
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

const app = express();
app.set('trust proxy', 1);
app.use((req, _res, next) => {
  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const rawPath = parsedUrl.searchParams.get('__path');
    if (
      rawPath !== null &&
      (parsedUrl.pathname === '/api/index' ||
        parsedUrl.pathname === '/api/index.ts' ||
        parsedUrl.pathname === '/api')
    ) {
      parsedUrl.searchParams.delete('__path');
      const cleanSubPath = rawPath.replace(/^\/+/, '');
      const qs = parsedUrl.searchParams.toString();
      req.url = `/api/${cleanSubPath}${qs ? `?${qs}` : ''}`;
    }
  } catch {
    // Keep original URL if malformed
  }
  next();
});
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  try {
    const { projectId } = getFirestoreConfig();
    res.json({ ok: true, projectId });
  } catch (err) {
    console.error('Health check failed:', err);
    res.status(500).json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' });
  }
});

app.get('/api/gallery', async (_req, res) => {
  try {
    const [momentDocs, songDocs, settings] = await Promise.all([
      firestoreListPublicActive('moments'),
      firestoreListPublicActive('songs'),
      fetchSettings(),
    ]);

    const moments = momentDocs
      .map(docToMoment)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    const songs = songDocs
      .map(docToSong)
      .sort((a, b) => a.orderIndex - b.orderIndex);

    res.json({ moments, songs, settings });
  } catch (err) {
    console.error('Failed to load gallery from Firestore:', err);
    res.status(500).json({ error: 'تعذر تحميل المعرض حالياً.' });
  }
});

app.get('/api/admin/status', async (req, res) => {
  try {
    const verifierDoc = await firestoreGet('adminAuth/verifier');
    const needsSetup = !verifierDoc?.fields;
    const token = extractBearerToken(req);
    const secrets = token ? await resolveSession(token) : null;
    res.json({
      needsSetup,
      authenticated: Boolean(secrets),
      persistentStorage: true,
    });
  } catch (err) {
    console.error('Admin status error:', err);
    res.status(500).json({ error: 'تعذر التحقق من حالة اللوحة.' });
  }
});

app.post('/api/admin/setup', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'محاولات كثيرة جداً. انتظر قليلاً ثم أعد المحاولة.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 4 || password.length > 128) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون بين 4 و 128 حرفاً.' });
    return;
  }

  try {
    const existingVerifier = await firestoreGet('adminAuth/verifier');
    if (existingVerifier?.fields) {
      res.status(409).json({ error: 'تم إعداد كلمة المرور مسبقاً.' });
      return;
    }

    const authSalt = crypto.randomBytes(16).toString('hex');
    const { authHash, writeProof, proofHash, encKeyHex } = derivePasswordSecrets(
      password,
      authSalt
    );

    await firestoreCommit([
      {
        relativePath: 'privateConfig/proof',
        fields: {
          proofHash: strVal(proofHash),
        },
        serverTimeFields: ['createdAt'],
        exists: false,
      },
      {
        relativePath: 'adminAuth/verifier',
        fields: {
          authSalt: strVal(authSalt),
          authHash: strVal(authHash),
        },
        serverTimeFields: ['createdAt'],
        exists: false,
      },
    ]);

    const token = await createSessionWithTicket({ writeProof, encKeyHex });
    res.json({ token });
  } catch (err) {
    console.error('Admin setup error:', err);
    res.status(500).json({ error: 'تعذر حفظ كلمة المرور.' });
  }
});

app.post('/api/admin/login', async (req, res) => {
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

  try {
    const verifierDoc = await firestoreGet('adminAuth/verifier');
    if (!verifierDoc?.fields) {
      res.status(400).json({ error: 'يرجى إعداد كلمة مرور لوحة التحكم أولاً.' });
      return;
    }

    const authSalt = readStr(verifierDoc.fields, 'authSalt');
    const expectedHash = readStr(verifierDoc.fields, 'authHash');
    const { authHash, writeProof, encKeyHex } = derivePasswordSecrets(password, authSalt);

    if (!verifyScryptHex(authHash, expectedHash)) {
      res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
      return;
    }

    const token = await createSessionWithTicket({ writeProof, encKeyHex });
    res.json({ token });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'تعذر تسجيل الدخول.' });
  }
});

app.get('/api/admin/state', requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const encKeyHex = req.adminSecrets!.encKeyHex;
    const [momentDocs, songDocs, settings, cloudinaryConfig] = await Promise.all([
      firestoreListPublicActive('moments'),
      firestoreListPublicActive('songs'),
      fetchSettings(),
      fetchCloudinaryConfig(encKeyHex),
    ]);

    res.json({
      moments: momentDocs.map(docToMoment).sort((a, b) => a.orderIndex - b.orderIndex),
      songs: songDocs.map(docToSong).sort((a, b) => a.orderIndex - b.orderIndex),
      settings,
      cloudinaryConfig,
    });
  } catch (err) {
    console.error('Admin state error:', err);
    res.status(500).json({ error: 'تعذر تحميل بيانات لوحة التحكم.' });
  }
});

app.put('/api/admin/cloudinary', requireAdmin, async (req: AuthedRequest, res) => {
  const cloudName =
    typeof req.body?.cloudName === 'string' ? req.body.cloudName.trim().slice(0, 120) : '';
  const uploadPreset =
    typeof req.body?.uploadPreset === 'string' ? req.body.uploadPreset.trim().slice(0, 120) : '';
  const folder =
    typeof req.body?.folder === 'string' ? req.body.folder.trim().slice(0, 120) : 'our-story';

  if (!cloudName || !uploadPreset) {
    res.status(400).json({ error: 'يرجى إدخال Cloud Name و Upload Preset.' });
    return;
  }

  try {
    const { writeProof, encKeyHex } = req.adminSecrets!;
    const configPayload: StoredCloudinaryConfig = {
      cloudName,
      uploadPreset,
      folder: folder || 'our-story',
      updatedAt: new Date().toISOString(),
    };
    const encryptedPayload = aesEncryptJson(configPayload, encKeyHex);
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    await firestoreCommit([
      ticketWrite,
      {
        relativePath: 'adminConfig/cloudinary',
        fields: {
          encryptedPayload: strVal(encryptedPayload),
          ticketId: strVal(ticketId),
        },
        serverTimeFields: ['updatedAt'],
      },
    ]);

    res.json({ cloudinaryConfig: configPayload });
  } catch (err) {
    console.error('Save Cloudinary error:', err);
    res.status(500).json({ error: 'فشل حفظ إعدادات Cloudinary.' });
  }
});

app.put('/api/admin/settings', requireAdmin, async (req: AuthedRequest, res) => {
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

  try {
    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    await firestoreCommit([
      ticketWrite,
      {
        relativePath: 'siteSettings/public',
        fields: {
          heroTitle: strVal(heroTitle),
          heroSubtitle: strVal(heroSubtitle),
          fianceeName: strVal(fianceeName),
          signature: strVal(signature),
          ticketId: strVal(ticketId),
        },
        serverTimeFields: ['updatedAt'],
      },
    ]);

    res.json({
      settings: {
        heroTitle,
        heroSubtitle,
        fianceeName,
        signature,
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('Save settings error:', err);
    res.status(500).json({ error: 'فشل حفظ الإعدادات.' });
  }
});

app.post('/api/admin/moments', requireAdmin, async (req: AuthedRequest, res) => {
  const mediaUrl =
    typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim().slice(0, 1000) : '';
  const mediaType = req.body?.mediaType === 'video' ? 'video' : 'image';
  const aspectRatio =
    req.body?.aspectRatio === 'landscape' || req.body?.aspectRatio === 'square'
      ? req.body.aspectRatio
      : 'portrait';
  const caption =
    typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 1000) : '';
  const hint = typeof req.body?.hint === 'string' ? req.body.hint.trim().slice(0, 120) : '';

  if (!mediaUrl || !isSafeHttpUrl(mediaUrl)) {
    res.status(400).json({ error: 'رابط الصورة أو الفيديو غير صالح.' });
    return;
  }

  try {
    const existingDocs = await firestoreListPublicActive('moments');
    const maxOrder = existingDocs.reduce(
      (max, d) => Math.max(max, readNum(d.fields, 'orderIndex', 0)),
      -1
    );
    const orderIndex = Math.min(maxOrder + 1, 10000);
    const id = `moment_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    await firestoreCommit([
      ticketWrite,
      {
        relativePath: `moments/${id}`,
        fields: {
          mediaUrl: strVal(mediaUrl),
          mediaType: strVal(mediaType),
          caption: strVal(caption),
          hint: strVal(hint),
          aspectRatio: strVal(aspectRatio),
          orderIndex: numVal(orderIndex),
          isPublic: boolVal(true),
          isDeleted: boolVal(false),
          ticketId: strVal(ticketId),
        },
        serverTimeFields: ['createdAt', 'updatedAt'],
        exists: false,
      },
    ]);

    const now = new Date().toISOString();
    res.status(201).json({
      moment: {
        id,
        mediaUrl,
        mediaType,
        caption,
        hint,
        aspectRatio,
        orderIndex,
        isPublic: true,
        createdAt: now,
        updatedAt: now,
      },
    });
  } catch (err) {
    console.error('Create moment error:', err);
    res.status(500).json({ error: 'تعذر حفظ الصورة/الفيديو في قاعدة البيانات.' });
  }
});

app.put('/api/admin/moments/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }

  try {
    const existingDoc = await firestoreGet(`moments/${id}`);
    if (!existingDoc?.fields) {
      res.status(404).json({ error: 'العنصر غير موجود.' });
      return;
    }

    const current = docToMoment(existingDoc);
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
    const createdAtTs = readTs(existingDoc.fields, 'createdAt', new Date().toISOString());

    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    await firestoreCommit([
      ticketWrite,
      {
        relativePath: `moments/${id}`,
        fields: {
          mediaUrl: strVal(current.mediaUrl),
          mediaType: strVal(current.mediaType),
          caption: strVal(nextCaption),
          hint: strVal(nextHint),
          aspectRatio: strVal(nextAspect),
          orderIndex: numVal(current.orderIndex),
          isPublic: boolVal(true),
          isDeleted: boolVal(false),
          ticketId: strVal(ticketId),
          createdAt: tsVal(createdAtTs),
        },
        serverTimeFields: ['updatedAt'],
        exists: true,
      },
    ]);

    res.json({
      moment: {
        ...current,
        caption: nextCaption,
        hint: nextHint,
        aspectRatio: nextAspect,
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('Update moment error:', err);
    res.status(500).json({ error: 'تعذر تحديث الذكرى.' });
  }
});

app.post('/api/admin/moments/reorder', requireAdmin, async (req: AuthedRequest, res) => {
  const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
  try {
    const existingDocs = await firestoreListPublicActive('moments');
    const idToOrder = new Map<string, number>();
    orderedIds.forEach((id: unknown, idx: number) => {
      if (typeof id === 'string' && isValidId(id)) {
        idToOrder.set(id, idx);
      }
    });

    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    const updates: BatchWriteSpec[] = [ticketWrite];
    for (const d of existingDocs) {
      const id = docIdFromName(d.name);
      if (!idToOrder.has(id) || !d.fields) continue;
      const m = docToMoment(d);
      const createdAtTs = readTs(d.fields, 'createdAt', new Date().toISOString());
      updates.push({
        relativePath: `moments/${id}`,
        fields: {
          mediaUrl: strVal(m.mediaUrl),
          mediaType: strVal(m.mediaType),
          caption: strVal(m.caption),
          hint: strVal(m.hint),
          aspectRatio: strVal(m.aspectRatio),
          orderIndex: numVal(Math.min(idToOrder.get(id)!, 10000)),
          isPublic: boolVal(true),
          isDeleted: boolVal(false),
          ticketId: strVal(ticketId),
          createdAt: tsVal(createdAtTs),
        },
        serverTimeFields: ['updatedAt'],
        exists: true,
      });
    }

    if (updates.length > 1) {
      await firestoreCommit(updates);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Reorder moments error:', err);
    res.status(500).json({ error: 'تعذر إعادة الترتيب.' });
  }
});

app.delete('/api/admin/moments/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }

  try {
    const existingDoc = await firestoreGet(`moments/${id}`);
    if (!existingDoc?.fields) {
      res.json({ ok: true });
      return;
    }

    const current = docToMoment(existingDoc);
    const createdAtTs = readTs(existingDoc.fields, 'createdAt', new Date().toISOString());
    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    await firestoreCommit([
      ticketWrite,
      {
        relativePath: `moments/${id}`,
        fields: {
          mediaUrl: strVal(current.mediaUrl),
          mediaType: strVal(current.mediaType),
          caption: strVal(current.caption),
          hint: strVal(current.hint),
          aspectRatio: strVal(current.aspectRatio),
          orderIndex: numVal(current.orderIndex),
          isPublic: boolVal(false),
          isDeleted: boolVal(true),
          ticketId: strVal(ticketId),
          createdAt: tsVal(createdAtTs),
        },
        serverTimeFields: ['updatedAt'],
        exists: true,
      },
    ]);

    res.json({ ok: true });
  } catch (err) {
    console.error('Delete moment error:', err);
    res.status(500).json({ error: 'تعذر حذف العنصر.' });
  }
});

app.post('/api/admin/songs', requireAdmin, async (req: AuthedRequest, res) => {
  const audioUrl =
    typeof req.body?.audioUrl === 'string' ? req.body.audioUrl.trim().slice(0, 1000) : '';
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

  try {
    const existingSongs = await firestoreListPublicActive('songs');
    const maxOrder = existingSongs.reduce(
      (max, d) => Math.max(max, readNum(d.fields, 'orderIndex', 0)),
      -1
    );
    const orderIndex = Math.min(maxOrder + 1, 10000);
    const isActive = existingSongs.length === 0;
    const id = `song_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    await firestoreCommit([
      ticketWrite,
      {
        relativePath: `songs/${id}`,
        fields: {
          title: strVal(title),
          artist: strVal(artist),
          audioUrl: strVal(audioUrl),
          isActive: boolVal(isActive),
          isPublic: boolVal(true),
          isDeleted: boolVal(false),
          orderIndex: numVal(orderIndex),
          ticketId: strVal(ticketId),
        },
        serverTimeFields: ['createdAt', 'updatedAt'],
        exists: false,
      },
    ]);

    const now = new Date().toISOString();
    res.status(201).json({
      song: {
        id,
        title,
        artist,
        audioUrl,
        isActive,
        isPublic: true,
        orderIndex,
        createdAt: now,
        updatedAt: now,
      },
    });
  } catch (err) {
    console.error('Create song error:', err);
    res.status(500).json({ error: 'تعذر حفظ الأغنية في قاعدة البيانات.' });
  }
});

app.post('/api/admin/songs/:id/activate', requireAdmin, async (req: AuthedRequest, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }

  try {
    const existingSongs = await firestoreListPublicActive('songs');
    if (!existingSongs.some((d) => docIdFromName(d.name) === id)) {
      res.status(404).json({ error: 'الأغنية غير موجودة.' });
      return;
    }

    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    const writes: BatchWriteSpec[] = [ticketWrite];
    for (const d of existingSongs) {
      if (!d.fields) continue;
      const s = docToSong(d);
      const createdAtTs = readTs(d.fields, 'createdAt', new Date().toISOString());
      writes.push({
        relativePath: `songs/${s.id}`,
        fields: {
          title: strVal(s.title),
          artist: strVal(s.artist),
          audioUrl: strVal(s.audioUrl),
          isActive: boolVal(s.id === id),
          isPublic: boolVal(true),
          isDeleted: boolVal(false),
          orderIndex: numVal(s.orderIndex),
          ticketId: strVal(ticketId),
          createdAt: tsVal(createdAtTs),
        },
        serverTimeFields: ['updatedAt'],
        exists: true,
      });
    }

    await firestoreCommit(writes);
    res.json({ ok: true });
  } catch (err) {
    console.error('Activate song error:', err);
    res.status(500).json({ error: 'تعذر تفعيل الأغنية.' });
  }
});

app.delete('/api/admin/songs/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }

  try {
    const existingSongs = await firestoreListPublicActive('songs');
    const target = existingSongs.find((d) => docIdFromName(d.name) === id);
    if (!target?.fields) {
      res.json({ ok: true });
      return;
    }

    const targetSong = docToSong(target);
    const createdAtTs = readTs(target.fields, 'createdAt', new Date().toISOString());
    const { writeProof } = req.adminSecrets!;
    const { ticketId, ticketWrite } = makeTicketSpec(writeProof);

    const writes: BatchWriteSpec[] = [
      ticketWrite,
      {
        relativePath: `songs/${id}`,
        fields: {
          title: strVal(targetSong.title),
          artist: strVal(targetSong.artist),
          audioUrl: strVal(targetSong.audioUrl),
          isActive: boolVal(false),
          isPublic: boolVal(false),
          isDeleted: boolVal(true),
          orderIndex: numVal(targetSong.orderIndex),
          ticketId: strVal(ticketId),
          createdAt: tsVal(createdAtTs),
        },
        serverTimeFields: ['updatedAt'],
        exists: true,
      },
    ];

    const remaining = existingSongs.filter((d) => docIdFromName(d.name) !== id);
    if (targetSong.isActive && remaining.length > 0 && remaining[0].fields) {
      const nextSong = docToSong(remaining[0]);
      const nextCreatedTs = readTs(remaining[0].fields, 'createdAt', new Date().toISOString());
      writes.push({
        relativePath: `songs/${nextSong.id}`,
        fields: {
          title: strVal(nextSong.title),
          artist: strVal(nextSong.artist),
          audioUrl: strVal(nextSong.audioUrl),
          isActive: boolVal(true),
          isPublic: boolVal(true),
          isDeleted: boolVal(false),
          orderIndex: numVal(nextSong.orderIndex),
          ticketId: strVal(ticketId),
          createdAt: tsVal(nextCreatedTs),
        },
        serverTimeFields: ['updatedAt'],
        exists: true,
      });
    }

    await firestoreCommit(writes);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete song error:', err);
    res.status(500).json({ error: 'تعذر حذف الأغنية.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'المسار غير موجود.' });
});

export default app;
