# Security Specification — ScholarsLedger Firestore Rules

## 1. Data Invariants

1. **Authenticated Identity & Verified Bootstrapped Admin**: Every read/write requires `request.auth != null`. Email-based bootstrapped admin access (`etenesh617@gmail.com`) strictly requires `request.auth.token.email_verified == true`.
2. **Role Isolation & No Self-Promotion**:
   - Users registering their own profile document in `/users/{userId}` can only create it with `role: 'pending'` unless they match the verified bootstrapped admin email (`etenesh617@gmail.com`).
   - Non-admin users can never alter `role` or write to `/admins/{adminId}`. Only an admin-approved `uid` with role `staff`, `teacher`, or `admin` can read or modify school records.
3. **PII Isolation**:
   - `/users/{userId}` containing email is readable only by its owner (`userId == request.auth.uid`) or an admin.
   - `/students`, `/teachers`, `/fees`, `/attendance`, `/grades` require `isStaffOrAbove()` (admin, teacher, or staff role verified in `/users/{uid}` or admin marker).
4. **Relational Integrity**:
   - A student with a non-empty `classId` must reference an existing `/classes/{classId}` document on create.
   - A class with a non-empty `teacherId` must reference an existing `/teachers/{teacherId}` document on create.
   - Every attendance record, grade record, and fee invoice must reference an existing `/students/{studentId}` (and existing `/classes/{classId}` where applicable).
5. **Immutable Identity & Server Timestamps**:
   - `ownerId` / `recordedBy` / `authorId` must equal `request.auth.uid` on create and remain unchanged on update.
   - `createdAt` must equal `request.time` on create and remain unchanged on update; `updatedAt` must equal `request.time` on create and update.
6. **Strict Schema & Size Bounds**:
   - Every string enforces explicit size limits matching `firebase-blueprint.json`.
   - Every document ID path variable matches `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
   - Extra ("shadow") keys are rejected on create and update via `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.
7. **Fee Ledger Bounds**:
   - `amount > 0`, `amountPaid >= 0`, and `amountPaid <= amount`.
   - `grades`: `maxScore > 0`, `score >= 0`, `score <= maxScore`.

## 2. The "Dirty Dozen" Attack Payloads

1. **Self-Role Escalation**: Pending user sends `POST /users/{uid}` with `{ role: "admin" }`. -> `PERMISSION_DENIED`.
2. **Unverified Admin Email Spoof**: Caller with `email: "etenesh617@gmail.com"` and `email_verified: false` reads `/students`. -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Student**: Admin creates `/students/stu_1` with an extra key `isScholarshipWinner: true`. -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Non-admin user calls `get /users/otherUid`. -> `PERMISSION_DENIED`.
5. **Poisoned Document ID**: Caller writes `/students/bad id with spaces; DROP`. -> `PERMISSION_DENIED`.
6. **Orphaned Attendance Record**: Teacher creates `/attendance/att_1` referencing nonexistent `studentId: "ghost_student"`. -> `PERMISSION_DENIED`.
7. **Forged Owner/Author ID**: Staff creates `/announcements/ann_1` with `authorId: "admin_uid"`. -> `PERMISSION_DENIED`.
8. **Client-Spoofed Timestamp**: Caller creates `/students/stu_2` with `createdAt: 2020-01-01T00:00:00Z`. -> `PERMISSION_DENIED`.
9. **Grade Score Overflow**: Teacher updates `/grades/grd_1` with `{ score: 150, maxScore: 100 }`. -> `PERMISSION_DENIED`.
10. **Negative Fee / Overpayment**: Admin creates `/fees/fee_1` with `{ amount: 500, amountPaid: 900 }`. -> `PERMISSION_DENIED`.
11. **Terminal State Overwrite (Graduated Student)**: Non-admin staff attempts to update a student whose `enrollmentStatus` is `'graduated'`. -> `PERMISSION_DENIED`.
12. **Blanket Unauthenticated List**: Unauthenticated caller runs `list /students`. -> `PERMISSION_DENIED`.
