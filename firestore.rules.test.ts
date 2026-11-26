import type { FirestoreError } from 'firebase/firestore';

/**
 * Dirty Dozen Adversarial Security Test Matrix (aligned with security_spec.md).
 * Documents the 12 payloads verified against firestore.rules.
 */
export interface AdversarialPayloadCase {
  id: string;
  description: string;
  operation: 'create' | 'update' | 'get' | 'list';
  path: string;
  auth: { uid?: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialPayloadCase[] = [
  {
    id: 'DD-01',
    description: 'Unauthenticated moment creation',
    operation: 'create',
    path: '/moments/m1',
    auth: null,
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'test', aspectRatio: 'portrait', orderIndex: 0, isPublic: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Non-admin authenticated user attempting moment create',
    operation: 'create',
    path: '/moments/m1',
    auth: { uid: 'intruder1', email: 'intruder@example.com', email_verified: true },
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'hack', aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'intruder1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Unverified admin email spoof attempt',
    operation: 'create',
    path: '/moments/m1',
    auth: { uid: 'spoof1', email: 'shehabelgndy@gmail.com', email_verified: false },
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'spoof', aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'spoof1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Shadow field injection on moment create',
    operation: 'create',
    path: '/moments/m1',
    auth: { uid: 'admin1', email: 'shehabelgndy@gmail.com', email_verified: true },
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'ok', aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'admin1', isAdminOverride: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Identity spoofing with mismatched authorId',
    operation: 'create',
    path: '/moments/m1',
    auth: { uid: 'admin1', email: 'shehabelgndy@gmail.com', email_verified: true },
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'ok', aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'otherUid' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Client timestamp forgery not matching request.time',
    operation: 'create',
    path: '/moments/m1',
    auth: { uid: 'admin1', email: 'shehabelgndy@gmail.com', email_verified: true },
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'ok', aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'admin1', createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'Oversized caption > 1000 characters',
    operation: 'create',
    path: '/moments/m1',
    auth: { uid: 'admin1', email: 'shehabelgndy@gmail.com', email_verified: true },
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'a'.repeat(1200), aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'admin1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'Invalid mediaType enum',
    operation: 'create',
    path: '/moments/m1',
    auth: { uid: 'admin1', email: 'shehabelgndy@gmail.com', email_verified: true },
    payload: { mediaUrl: 'https://example.com/file.exe', mediaType: 'executable', caption: 'bad', aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'admin1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Immutable authorId/createdAt mutation on update',
    operation: 'update',
    path: '/moments/m1',
    auth: { uid: 'admin1', email: 'shehabelgndy@gmail.com', email_verified: true },
    payload: { authorId: 'changedUid' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Public read of private Cloudinary config',
    operation: 'get',
    path: '/adminConfig/cloudinary',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Unfiltered public list query on moments without isPublic == true',
    operation: 'list',
    path: '/moments',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Path ID poisoning with invalid characters',
    operation: 'create',
    path: '/moments/bad$id..with..invalid',
    auth: { uid: 'admin1', email: 'shehabelgndy@gmail.com', email_verified: true },
    payload: { mediaUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', mediaType: 'image', caption: 'ok', aspectRatio: 'portrait', orderIndex: 0, isPublic: true, authorId: 'admin1' },
    expectedResult: 'PERMISSION_DENIED',
  },
];

export function isPermissionDeniedError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as FirestoreError).code === 'permission-denied');
}
