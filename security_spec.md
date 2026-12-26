# Security Specification — Yofrida Cross-Device Recovery Workspaces

## 1. Data Invariants
1. **No Account Enumeration**: `list` operations on `/workspaces` are strictly denied (`allow list: if false;`). Only a client holding the secret recovery code can compute its SHA-256 `codeHash` (`^[a-f0-9]{64}$`) and fetch `/workspaces/{codeHash}`.
2. **Hash Integrity & Immutability**: On `/workspaces/{codeHash}`, `codeHash` must equal the path ID and remain immutable on every update. `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must always equal `request.time`.
3. **Master Gate on Subcollections**: Documents in `people`, `attendance`, and `payments` may only be accessed if the parent `/workspaces/{codeHash}` document exists.
4. **Strict Keys & Type/Size Bounds**: Every create and update validates exact required and allowed keys, enum values, positive numeric bounds, regex IDs, and string lengths to block shadow fields and resource poisoning.
5. **No PII Leakage**: The database stores no user email, phone number, home address, or plaintext recovery codes.

## 2. Dirty Dozen Payloads (Rejected by Rules)
1. **Enumerate Workspaces (`LIST /workspaces`)** -> Denied (`allow list: if false`).
2. **Invalid `codeHash` ID (`GET /workspaces/short-id`)** -> Denied by `isValidCodeHash`.
3. **Mismatched `codeHash` (`CREATE /workspaces/{hashA}` with `codeHash: hashB`)** -> Denied by `incoming().codeHash == codeHash`.
4. **Shadow Field Injection (`CREATE /workspaces/{hash}` with extra `isAdmin: true`)** -> Denied by `hasOnly(...)`.
5. **Mutating Immutable `createdAt` or `codeHash` on Update** -> Denied by equality checks with `existing()`.
6. **Client-Forged Timestamp (`CREATE` with `updatedAt` != `request.time`)** -> Denied by `== request.time`.
7. **Oversized Username (1000 chars)** -> Denied by `size() <= 36`.
8. **Orphaned Person Write (`/workspaces/{nonExistentHash}/people/p_1`)** -> Denied by parent `exists(...)`.
9. **Invalid Attendance Date Key (`attendance/not-a-date`)** -> Denied by `isValidDateISO`.
10. **Invalid Category Enum (`category: "Universidad"`)** -> Denied by allowlist check.
11. **Negative Payment Amount (`amount: -5000`)** -> Denied by `amount >= 0`.
12. **Path Variable Poisoning (`people/../../hack` or 200-char ID)** -> Denied by `isValidId`.
