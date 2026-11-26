# Security Specification (Payload-First Security TDD)

## 1. Data Invariants

1. **Admin-Only Mutations**: No unauthenticated visitor or non-admin authenticated user may create, update, or delete any document in `moments`, `songs`, `siteSettings`, `adminConfig`, or `admins`.
2. **Email Verification Mandate**: Admin identity checks require `request.auth != null && request.auth.token.email_verified == true`. Unverified emails cannot pass `isAdmin()`.
3. **Private Cloudinary Config Isolation**: `adminConfig/{configId}` (which holds the Cloudinary `cloudName` and `uploadPreset`) is strictly unreadable (`get` and `list` denied) to anyone except `isAdmin()`.
4. **Public List Query Enforcement**: Public `list` operations on `moments` and `songs` strictly enforce `resource.data.isPublic == true || isAdmin()` in the rule itself. Non-public drafts cannot be queried by public visitors.
5. **Strict Schema & Immutability**: Every `create` validates exact required and allowed keys (`hasAll` + `hasOnly`), string length bounds, enum values, `authorId == request.auth.uid`, and `createdAt == request.time && updatedAt == request.time`. Every `update` validates `isValid[Entity](incoming())`, `affectedKeys().hasOnly(...)`, immutable `authorId`/`createdAt`, and `updatedAt == request.time`.
6. **Path ID Hardening**: Single-document operations validate `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated Moment Create**: `create /moments/m1` with `auth: null` -> DENIED.
2. **Non-Admin Authenticated Moment Create**: `create /moments/m1` with verified email `intruder@example.com` -> DENIED.
3. **Unverified Admin Email Spoof**: `create /moments/m1` with `email: 'shehabelgndy@gmail.com'`, `email_verified: false` -> DENIED.
4. **Shadow Field Injection on Moment**: `create /moments/m1` as admin with extra key `isAdminOverride: true` -> DENIED (`hasOnly` check).
5. **Identity Spoofing on Moment**: `create /moments/m1` as admin with `authorId: 'someone-else'` -> DENIED (`authorId == request.auth.uid`).
6. **Client Timestamp Forgery**: `create /moments/m1` as admin with `createdAt: '2020-01-01T00:00:00Z'` != `request.time` -> DENIED.
7. **Oversized Caption Resource Poisoning**: `create /moments/m1` as admin with 5000-char `caption` -> DENIED (`size() <= 1000`).
8. **Invalid MediaType Enum**: `create /moments/m1` as admin with `mediaType: 'executable'` -> DENIED.
9. **Immutable Field Mutation on Update**: `update /moments/m1` as admin changing `createdAt` or `authorId` -> DENIED.
10. **Public Read of Private Cloudinary Config**: `get /adminConfig/cloudinary` with `auth: null` or non-admin -> DENIED.
11. **Public List of Unfiltered Private Moments**: `list /moments` without `where('isPublic', '==', true)` when non-public docs exist -> DENIED (`resource.data.isPublic == true`).
12. **Path ID Poisoning**: `create /moments/bad$id..with..slashes` as admin -> DENIED (`isValidId`).
