# Security Specification & Payload-First TDD — Controle de Refugo (Correios)

## 1. Data Invariants

1. **Ownership & Identity Integrity**: Every record in `refugos`, `motivos_refugo`, and `fechamentos_mensais` MUST include `ownerId == request.auth.uid` on creation, and `ownerId` is immutable on update.
2. **Email Verification Gate**: All writes require `request.auth != null` AND `request.auth.token.email_verified == true`.
3. **Admin Escalation Prevention**: Users creating `/users/{userId}` may only assign `role == 'operador'` unless they are the verified bootstrapped admin (`heltoncorreios@gmail.com`). Users cannot mutate `role` or `uid` on update unless they are the bootstrapped admin.
4. **PII Isolation**: `/users/{userId}` contains `email` and `matricula`. `get` is restricted to `userId == request.auth.uid || isBootstrappedAdmin()`, and `list` is restricted solely to `isBootstrappedAdmin()`.
5. **Strict Schema & Size Boundaries**: All writes pass `isValid[Entity](incoming())`, enforcing `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, strict regex patterns (`codigoObjeto`, `motivoCodigo`, `dataRegistro`, `mesReferencia`, `id`), and bounded integer ranges (`1 <= quantidade <= 10000`).
6. **Temporal Integrity**: `createdAt == request.time` on create (and immutable on update); `updatedAt == request.time` on both create and update.
7. **Terminal State Locking**: In `fechamentos_mensais`, once `status == 'Fechado'`, non-admin users cannot modify the record (`existing().status != 'Fechado' || isBootstrappedAdmin()`).
8. **Secure List Queries**: `allow list` never uses `get()` or `exists()` and strictly evaluates `isBootstrappedAdmin() || resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Create (`refugos`)**: `auth = null` attempting to create a valid `RefugoEntry`. -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof (`refugos`)**: `auth.token.email = 'heltoncorreios@gmail.com'` with `email_verified = false`. -> `PERMISSION_DENIED`.
3. **Identity Spoofing (`refugos`)**: `auth.uid = 'userA'` attempting to create a `RefugoEntry` with `ownerId = 'userB'`. -> `PERMISSION_DENIED`.
4. **Shadow Field Injection (`refugos`)**: Valid `RefugoEntry` payload plus extra `"isApproved": true` ghost field. -> `PERMISSION_DENIED`.
5. **Resource Poisoning / Path ID Overflow (`refugos`)**: Document ID longer than 128 chars or containing invalid characters (`../bad$id`). -> `PERMISSION_DENIED`.
6. **Self-Assigned Admin Role (`users`)**: Standard user `userA` creating `/users/userA` with `role: "admin"`. -> `PERMISSION_DENIED`.
7. **Privilege Escalation Update (`users`)**: Standard user `userA` updating `/users/userA` to change `role` from `"operador"` to `"admin"`. -> `PERMISSION_DENIED`.
8. **PII Cross-User Read (`users`)**: `userA` calling `get` on `/users/userB`. -> `PERMISSION_DENIED`.
9. **Blanket List Query (`refugos`)**: `userA` calling `list` on `/refugos` without filtering `ownerId == 'userA'`. -> `PERMISSION_DENIED`.
10. **Quantity Type / Range Poisoning (`refugos`)**: Setting `quantidade: -5` or `quantidade: 9999999` or `quantidade: "10"`. -> `PERMISSION_DENIED`.
11. **Client-Forged Timestamp (`refugos`)**: Setting `createdAt` or `updatedAt` to a past/arbitrary timestamp instead of `request.time`. -> `PERMISSION_DENIED`.
12. **Terminal State Bypass (`fechamentos_mensais`)**: Non-admin attempting to update a `FechamentoMensal` whose existing `status` is `'Fechado'`. -> `PERMISSION_DENIED`.
