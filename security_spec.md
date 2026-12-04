# ZYNEXA – AI LIFE OS Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every user profile (`/users/{userId}`) and every module subcollection (`conversations`, `messages`, `plans`, `creations`, `actions`, `insights`, `checkins`) is readable and writable exclusively by the authenticated, email-verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Listing `/users` is globally denied.
2. **Master Gate Relational Sync**: Subcollection creations verify parent ownership/existence (`exists(/databases/$(database)/documents/users/$(userId))`, and for messages `get(.../conversations/$(conversationId)).data.userId == request.auth.uid`).
3. **Approval-First Terminal State Locking**: Every `ExecutionAction` in `/users/{userId}/actions/{actionId}` must be created with `status == 'pending_approval'`. Once updated to a terminal state (`executed`, `manual_handoff`, or `rejected`), further updates are strictly denied.
4. **Temporal & Structural Integrity**: `createdAt` and `updatedAt` must equal `request.time` on create; `createdAt` and `userId` are immutable on update; all strings and arrays enforce strict `.size()` bounds matching `firebase-blueprint.json`.
5. **Query Enforcer**: Every `allow list` rule evaluates `resource.data.userId == request.auth.uid` so unauthenticated or cross-user queries are rejected at the rule layer.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User PII Read**: Authenticated user B attempts `get(/users/userA)` -> DENIED.
2. **Blanket User Listing**: Authenticated user A attempts `list(/users)` -> DENIED.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a Plan -> DENIED.
4. **Shadow Field Injection**: User A creates a Plan including ghost key `isAdmin: true` -> DENIED by `hasOnly(...)`.
5. **Identity Spoofing**: User A creates a Conversation under `/users/userA/conversations/c1` with `userId: "userB"` -> DENIED.
6. **ID Poisoning**: User A attempts to create `/users/userA/plans/../../evil$id` or a 200-char ID -> DENIED by `isValidId()`.
7. **Approval Bypass on Create**: User A creates an ExecutionAction with `status: "executed"` directly -> DENIED.
8. **Terminal State Tampering**: User A updates an already `executed` ExecutionAction back to `pending_approval` -> DENIED.
9. **Client Timestamp Forgery**: User A creates a Creation with a backdated client timestamp instead of `request.time` -> DENIED.
10. **Immutable Field Mutation**: User A updates a Plan attempting to alter `createdAt` or `userId` -> DENIED.
11. **Array Exhaustion (Denial of Wallet)**: User A creates a Plan with 50 steps (`> 30`) or string exceeding `maxLength` -> DENIED.
12. **Orphaned Message Creation**: User A writes a Message to a nonexistent `conversationId` -> DENIED by Master Gate `get()`.
