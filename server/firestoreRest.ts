import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(currentDir, '../firebase-applet-config.json'),
    path.resolve(currentDir, 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as FirebaseAppletConfig;
    }
  }
  throw new Error('firebase-applet-config.json not found');
}

const firebaseConfig = loadFirebaseConfig();

const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const API_KEY = firebaseConfig.apiKey;

const DOC_ROOT_PATH = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;
const BASE_URL = `https://firestore.googleapis.com/v1/${DOC_ROOT_PATH}`;

export type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null };

export interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

export function strVal(v: string): FirestoreValue {
  return { stringValue: v };
}

export function numVal(v: number): FirestoreValue {
  return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
}

export function boolVal(v: boolean): FirestoreValue {
  return { booleanValue: v };
}

export function tsVal(v: string): FirestoreValue {
  return { timestampValue: v };
}

export function readStr(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = ''): string {
  const val = fields?.[key];
  if (val && 'stringValue' in val) return val.stringValue;
  return fallback;
}

export function readNum(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = 0): number {
  const val = fields?.[key];
  if (!val) return fallback;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  return fallback;
}

export function readBool(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = false): boolean {
  const val = fields?.[key];
  if (val && 'booleanValue' in val) return val.booleanValue;
  return fallback;
}

export function readTs(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = ''): string {
  const val = fields?.[key];
  if (val && 'timestampValue' in val) return val.timestampValue;
  return fallback;
}

export function docIdFromName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

export function docName(relativePath: string): string {
  return `${DOC_ROOT_PATH}/${relativePath}`;
}

export async function firestoreGet(relativePath: string): Promise<FirestoreDocument | null> {
  const url = `${BASE_URL}/${relativePath}?key=${encodeURIComponent(API_KEY)}`;
  const res = await fetch(url);
  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Firestore GET ${relativePath} failed (${res.status}): ${text}`);
  }
  return JSON.parse(text) as FirestoreDocument;
}

export async function firestoreListPublicActive(collectionId: string): Promise<FirestoreDocument[]> {
  const url = `${BASE_URL}:runQuery?key=${encodeURIComponent(API_KEY)}`;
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

export interface BatchWriteSpec {
  relativePath: string;
  fields: Record<string, FirestoreValue>;
  serverTimeFields?: string[];
  exists?: boolean;
}

export async function firestoreCommit(writes: BatchWriteSpec[]): Promise<void> {
  const url = `${BASE_URL}:commit?key=${encodeURIComponent(API_KEY)}`;
  const payload = {
    writes: writes.map((w) => {
      const entry: Record<string, unknown> = {
        update: {
          name: docName(w.relativePath),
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
