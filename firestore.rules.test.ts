/**
 * Security Rules Verification Suite for Dirty Dozen Attack Payloads.
 * Maps each attack vector from security_spec.md to expected Firestore rules rejections.
 */
export interface DirtyDozenCase {
  id: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actorRole: string;
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 'DD-01-self-escalation',
    targetPath: '/users/user_1',
    operation: 'create',
    actorRole: 'unassigned',
    payload: { uid: 'user_1', email: 'u@example.com', displayName: 'Attacker', role: 'admin' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02-shadow-ghost-field',
    targetPath: '/users/user_1',
    operation: 'update',
    actorRole: 'pending',
    payload: { displayName: 'Ali', isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03-unverified-email-spoof',
    targetPath: '/projects/proj_1',
    operation: 'create',
    actorRole: 'unverified_admin_email',
    payload: { id: 'proj_1', name: 'Fake', code: 'F-1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04-cross-project-read',
    targetPath: '/projects/proj_2/documents/doc_1',
    operation: 'get',
    actorRole: 'site_engineer_proj_1',
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05-client-read-boq',
    targetPath: '/projects/proj_1/documents',
    operation: 'list',
    actorRole: 'client_engineer',
    payload: { whereFolder: 'boq' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06-client-read-purchases',
    targetPath: '/projects/proj_1/purchases',
    operation: 'list',
    actorRole: 'client_engineer',
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07-engineer-mark-ok',
    targetPath: '/projects/proj_1/purchases/pur_1',
    operation: 'update',
    actorRole: 'site_engineer',
    payload: { status: 'ok', purchasedBy: 'eng_1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08-officeman-create-purchase',
    targetPath: '/projects/proj_1/purchases/pur_2',
    operation: 'create',
    actorRole: 'office_man',
    payload: { itemName: 'Steel', quantity: 10, unit: 'tons', source: 'engineer_request', status: 'pending' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09-workshop-create-item',
    targetPath: '/projects/proj_1/workshopItems/ws_1',
    operation: 'create',
    actorRole: 'workshop_staff',
    payload: { itemName: 'Unauthorized Gate', quantity: 1, unit: 'pcs', status: 'pending' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10-immutable-field-tamper',
    targetPath: '/projects/proj_1/workshopItems/ws_1',
    operation: 'update',
    actorRole: 'site_engineer',
    payload: { createdBy: 'another_uid', itemName: 'Door Frame' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11-forged-timestamp',
    targetPath: '/projects/proj_1/expenses/exp_1',
    operation: 'create',
    actorRole: 'foreman',
    payload: { title: 'Fuel', amount: 1500, createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12-id-poisoning',
    targetPath: '/projects/bad$id/documents/doc_1',
    operation: 'create',
    actorRole: 'site_engineer',
    payload: { id: 'bad$id' },
    expectedResult: 'PERMISSION_DENIED',
  },
];
