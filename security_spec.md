# Security Specification & Payload-First Verification

## 1. Data Invariants
1. **Admin-Only Role Assignment**: Newly signed-up users MUST start with `role == 'pending'` and CANNOT escalate their own role or assign themselves to projects. Only the verified Admin can assign user roles and project memberships.
2. **Project Membership Gate (Master Gate)**: No non-admin user may read or write any project subcollection (`documents`, `fileBlobs`, `purchases`, `expenses`, `workshopItems`) unless `/projects/{projectId}/members/{request.auth.uid}` exists.
3. **Foreman-Exclusive Purchase OK**: Only a project member with `role == 'foreman'` may mark a purchase item `status: 'ok'`, upload purchase receipts on engineer requests, or create `foreman_manual` purchases. Even Site Engineers and Office Men cannot mark an item OK.
4. **Strict Folder Isolation**:
   - `client_engineer` can ONLY read `ntg_forms`, `site_pictures`, `variation_drawings`, `snag_list`, and `handover_letters`. They are strictly denied `boq`, `drawings`, `purchases`, `expenses`, and `workshopItems`.
   - `workshop_staff` can ONLY read/update `workshopItems` and upload/read `workshop` file blobs.
   - `contractor` can ONLY read `drawings`, `variation_drawings`, `boq`, `site_pictures`, and `snag_list`.
5. **PII Isolation**: User emails in `/users/{userId}` are readable only by the profile owner or Admin; `/projects/{projectId}/members` omits PII (`email`, `phone`).
6. **Temporal & Identity Integrity**: `createdAt` and `updatedAt` MUST equal `request.time` on writes; author fields (`uploadedBy`, `requestedBy`, `createdBy`) MUST equal `request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Privilege Escalation on Signup**: User creates `/users/{uid}` with `role: "admin"` or `role: "foreman"`. -> `PERMISSION_DENIED`.
2. **Ghost Field Injection (Shadow Update)**: User updates `/users/{uid}` with `{ displayName: "Ali", isVerified: true }`. -> `PERMISSION_DENIED`.
3. **Email Spoofing Without Verification**: Attacker signs in with `email_verified: false` claiming admin email. -> `PERMISSION_DENIED`.
4. **Cross-Project Infiltration**: User assigned to `proj_1` tries to read `/projects/proj_2/documents/doc_1`. -> `PERMISSION_DENIED`.
5. **Client Engineer Reading BOQ**: `client_engineer` queries `/projects/{projectId}/documents` with `where('folder', '==', 'boq')`. -> `PERMISSION_DENIED`.
6. **Client Engineer Reading Purchases**: `client_engineer` tries to list `/projects/{projectId}/purchases`. -> `PERMISSION_DENIED`.
7. **Site Engineer Marking Purchase OK**: `site_engineer` updates `/projects/{projectId}/purchases/{id}` setting `status: "ok"`. -> `PERMISSION_DENIED`.
8. **Office Man Uploading Purchase Request**: `office_man` attempts to create a purchase item. -> `PERMISSION_DENIED`.
9. **Workshop Staff Deleting Workshop Item**: `workshop_staff` tries to delete `/projects/{projectId}/workshopItems/{id}` or create a new item. -> `PERMISSION_DENIED`.
10. **Tampering Immutable Owner/Project IDs**: `site_engineer` updates a workshop item changing `createdBy` or `projectId`. -> `PERMISSION_DENIED`.
11. **Fake Client Timestamp Injection**: User submits `createdAt` set to a past date instead of `serverTimestamp()`. -> `PERMISSION_DENIED`.
12. **Path Variable ID Poisoning**: User attempts to write document ID `../../etc/passwd` or >128 char junk string. -> `PERMISSION_DENIED`.
