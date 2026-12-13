import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AssignedProjectIndex,
  BlobFolder,
  canAccessTab,
  ChatMessage,
  CommentTargetType,
  DailyExpense,
  DocFolder,
  EffectiveRole,
  ExpenseCategory,
  FileBlob,
  ItemComment,
  Project,
  ProjectDocument,
  ProjectMember,
  ProjectRole,
  ProjectStatus,
  PurchaseItem,
  SelectableProjectPic,
  UserProfile,
  UserRole,
  WelcomeSlide,
  WelcomeSlideId,
  WorkshopItem,
} from '../types';
import { generateId, PreparedFilePayload } from '../utils/fileHelpers';
import {
  getCachedBlob,
  setCachedAdminProjects,
  setCachedAssignedProjects,
  setCachedBlob,
  setCachedChatMessages,
  setCachedExpenses,
  setCachedFolderDocs,
  setCachedProfile,
  setCachedProject,
  setCachedPurchases,
  setCachedWelcomeSlides,
  setCachedWorkshopItems,
} from '../utils/localCache';

const blobCache = new Map<string, FileBlob>();

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const path = `users/${firebaseUser.uid}`;
  try {
    const ref = doc(db, 'users', firebaseUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const profile = snap.data() as UserProfile;
      setCachedProfile(profile);
      return profile;
    }

    const email = (firebaseUser.email || '').slice(0, 200);
    const isBootstrap =
      email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
      firebaseUser.emailVerified;
    const displayName = (firebaseUser.displayName || email.split('@')[0] || 'Team Member').slice(
      0,
      120
    );

    const newProfile = {
      uid: firebaseUser.uid,
      email,
      displayName,
      role: (isBootstrap ? 'admin' : 'pending') as UserRole,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    const createdSnap = await getDoc(ref);
    const created = createdSnap.data() as UserProfile;
    setCachedProfile(created);
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateOwnProfileDetails(
  uid: string,
  displayName: string,
  companyTitle: string,
  phone: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.trim().slice(0, 120),
      companyTitle: companyTitle.trim().slice(0, 120),
      phone: phone.trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateUserRole(uid: string, role: UserRole): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllProjectsAdmin(): Promise<Project[]> {
  const path = 'projects';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    const projects = snap.docs.map((d) => d.data() as Project);
    if (auth.currentUser?.uid) {
      setCachedAdminProjects(auth.currentUser.uid, projects);
    }
    return projects;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAssignedProjectsForUser(uid: string): Promise<AssignedProjectIndex[]> {
  const path = `users/${uid}/assignedProjects`;
  try {
    const q = query(collection(db, 'users', uid, 'assignedProjects'), limit(100));
    const snap = await getDocs(q);
    const projects = snap.docs.map((d) => d.data() as AssignedProjectIndex);
    setCachedAssignedProjects(uid, projects);
    return projects;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getProjectById(projectId: string): Promise<Project | null> {
  const path = `projects/${projectId}`;
  try {
    const snap = await getDoc(doc(db, 'projects', projectId));
    if (!snap.exists()) return null;
    const project = snap.data() as Project;
    setCachedProject(project);
    return project;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createProject(
  input: {
    name: string;
    code: string;
    clientName: string;
    clientUser?: UserProfile | null;
    location: string;
    description?: string;
    coverFile?: PreparedFilePayload | null;
  },
  adminUid: string
): Promise<Project> {
  const id = generateId('proj');
  const path = `projects/${id}`;
  try {
    const payload: Record<string, unknown> = {
      id,
      name: input.name.trim().slice(0, 160),
      code: input.code.trim().toUpperCase().slice(0, 40),
      clientName: input.clientName.trim().slice(0, 160),
      location: input.location.trim().slice(0, 160),
      description: (input.description || '').trim().slice(0, 1000),
      status: 'active' as ProjectStatus,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.clientUser) {
      payload.clientUid = input.clientUser.uid;
    }

    await setDoc(doc(db, 'projects', id), payload);

    if (input.coverFile) {
      const coverBlobId = await storeFileBlob(id, 'project_cover', input.coverFile, adminUid);
      await updateDoc(doc(db, 'projects', id), {
        coverBlobId,
        updatedAt: serverTimestamp(),
      });
    }

    const snap = await getDoc(doc(db, 'projects', id));
    const created = snap.data() as Project;

    if (input.clientUser) {
      await assignUserToProject(created, input.clientUser, 'client_engineer', adminUid);
    }

    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectCoverImage(
  projectId: string,
  coverFile: PreparedFilePayload,
  adminUid: string
): Promise<string> {
  const path = `projects/${projectId}`;
  try {
    const coverBlobId = await storeFileBlob(projectId, 'project_cover', coverFile, adminUid);
    const members = await listProjectMembers(projectId);
    const batch = writeBatch(db);
    batch.update(doc(db, 'projects', projectId), {
      coverBlobId,
      updatedAt: serverTimestamp(),
    });
    for (const member of members) {
      batch.update(doc(db, 'users', member.uid, 'assignedProjects', projectId), {
        coverBlobId,
      });
    }
    await batch.commit();
    return coverBlobId;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectStatus(
  projectId: string,
  status: ProjectStatus
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listProjectMembers(projectId: string): Promise<ProjectMember[]> {
  const path = `projects/${projectId}/members`;
  try {
    const q = query(collection(db, 'projects', projectId, 'members'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProjectMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function assignUserToProject(
  project: Project,
  user: UserProfile,
  role: ProjectRole,
  adminUid: string
): Promise<void> {
  const path = `projects/${project.id}/members/${user.uid}`;
  const existingMembers = await listProjectMembers(project.id);
  const existingClient = existingMembers.find((m) => m.role === 'client_engineer');

  if (role === 'client_engineer') {
    if (existingClient && existingClient.uid !== user.uid) {
      throw new Error(
        `This project already belongs to Client ${existingClient.displayName}. Remove the current client first so only one client can access this project.`
      );
    }
    if (project.clientUid && project.clientUid !== user.uid) {
      throw new Error(
        'This project is already locked to another client. Remove the existing client before assigning a new one.'
      );
    }
  }

  try {
    if (role === 'client_engineer') {
      await updateDoc(doc(db, 'projects', project.id), {
        clientUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else if (project.clientUid === user.uid) {
      await updateDoc(doc(db, 'projects', project.id), {
        clientUid: '',
        updatedAt: serverTimestamp(),
      });
    }

    const batch = writeBatch(db);
    const memberRef = doc(db, 'projects', project.id, 'members', user.uid);
    const indexRef = doc(db, 'users', user.uid, 'assignedProjects', project.id);

    batch.set(memberRef, {
      uid: user.uid,
      displayName: user.displayName.slice(0, 120),
      role,
      assignedAt: serverTimestamp(),
      assignedBy: adminUid,
    });

    const assignedPayload: Record<string, unknown> = {
      projectId: project.id,
      projectName: project.name.slice(0, 160),
      projectCode: project.code.slice(0, 40),
      clientName: project.clientName.slice(0, 160),
      location: project.location.slice(0, 160),
      projectStatus: project.status,
      role,
      assignedAt: serverTimestamp(),
      assignedBy: adminUid,
    };
    if (project.coverBlobId) {
      assignedPayload.coverBlobId = project.coverBlobId;
    }

    batch.set(indexRef, assignedPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeUserFromProject(projectId: string, uid: string): Promise<void> {
  const path = `projects/${projectId}/members/${uid}`;
  try {
    const projectSnap = await getDoc(doc(db, 'projects', projectId));
    const projectData = projectSnap.exists() ? (projectSnap.data() as Project) : null;

    const batch = writeBatch(db);
    batch.delete(doc(db, 'projects', projectId, 'members', uid));
    batch.delete(doc(db, 'users', uid, 'assignedProjects', projectId));
    if (projectData?.clientUid === uid) {
      batch.update(doc(db, 'projects', projectId), {
        clientUid: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function storeFileBlob(
  projectId: string,
  folder: BlobFolder,
  file: PreparedFilePayload,
  uploadedBy: string
): Promise<string> {
  const blobId = generateId('blob');
  const path = `projects/${projectId}/fileBlobs/${blobId}`;
  try {
    const payload = {
      id: blobId,
      projectId,
      folder,
      fileName: file.fileName.slice(0, 200),
      mimeType: file.mimeType.slice(0, 100),
      dataUrl: file.dataUrl,
      uploadedBy,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'projects', projectId, 'fileBlobs', blobId), payload);
    const localBlob: FileBlob = {
      id: blobId,
      projectId,
      folder,
      fileName: payload.fileName,
      mimeType: payload.mimeType,
      dataUrl: payload.dataUrl,
      uploadedBy,
    };
    blobCache.set(`${projectId}:${blobId}`, localBlob);
    setCachedBlob(projectId, localBlob);
    return blobId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchFileBlob(projectId: string, blobId: string): Promise<FileBlob | null> {
  const key = `${projectId}:${blobId}`;
  const cached = blobCache.get(key);
  if (cached) return cached;

  const diskCached = getCachedBlob(projectId, blobId);
  if (diskCached) {
    blobCache.set(key, diskCached);
    return diskCached;
  }

  const path = `projects/${projectId}/fileBlobs/${blobId}`;
  try {
    const snap = await getDoc(doc(db, 'projects', projectId, 'fileBlobs', blobId));
    if (!snap.exists()) return null;
    const blob = snap.data() as FileBlob;
    blobCache.set(key, blob);
    setCachedBlob(projectId, blob);
    return blob;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listDocumentsByFolder(
  projectId: string,
  folder: DocFolder
): Promise<ProjectDocument[]> {
  const path = `projects/${projectId}/documents`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'documents'),
      where('folder', '==', folder),
      limit(120)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as ProjectDocument);
    const sorted = items.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() || 0;
      const tb = b.createdAt?.toMillis?.() || 0;
      return tb - ta;
    });
    setCachedFolderDocs(projectId, folder, sorted);
    return sorted;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createProjectDocument(
  projectId: string,
  folder: DocFolder,
  input: {
    title: string;
    referenceCode?: string;
    notes?: string;
    letterBody?: string;
    entryDate?: string;
    externalUrl?: string;
    file?: PreparedFilePayload | null;
  },
  user: { uid: string; displayName: string; role: string }
): Promise<ProjectDocument> {
  const docId = generateId('doc');
  const path = `projects/${projectId}/documents/${docId}`;
  try {
    let blobId = '';
    let fileName = '';
    let mimeType = '';
    let fileSizeBytes = 0;

    if (input.file) {
      blobId = await storeFileBlob(projectId, folder, input.file, user.uid);
      fileName = input.file.fileName.slice(0, 200);
      mimeType = input.file.mimeType.slice(0, 100);
      fileSizeBytes = Math.min(input.file.sizeBytes, 1_000_000);
    }

    const payload: Record<string, unknown> = {
      id: docId,
      projectId,
      folder,
      title: input.title.trim().slice(0, 200),
      uploadedBy: user.uid,
      uploadedByName: user.displayName.slice(0, 120),
      uploadedByRole: user.role.slice(0, 40),
      createdAt: serverTimestamp(),
    };

    if (input.referenceCode?.trim()) {
      payload.referenceCode = input.referenceCode.trim().slice(0, 80);
    }
    if (input.notes?.trim()) {
      payload.notes = input.notes.trim().slice(0, 2000);
    }
    if (input.letterBody?.trim()) {
      payload.letterBody = input.letterBody.trim().slice(0, 8000);
    }
    if (input.entryDate?.trim()) {
      payload.entryDate = input.entryDate.trim().slice(0, 20);
    }
    if (input.externalUrl?.trim()) {
      payload.externalUrl = input.externalUrl.trim().slice(0, 500);
    }
    if (blobId) {
      payload.blobId = blobId;
      payload.fileName = fileName;
      payload.mimeType = mimeType;
      payload.fileSizeBytes = fileSizeBytes;
    }

    await setDoc(doc(db, 'projects', projectId, 'documents', docId), payload);
    const created = await getDoc(doc(db, 'projects', projectId, 'documents', docId));
    return created.data() as ProjectDocument;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteProjectDocument(
  projectId: string,
  docId: string,
  blobId?: string
): Promise<void> {
  const path = `projects/${projectId}/documents/${docId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'documents', docId));
    if (blobId) {
      await deleteDoc(doc(db, 'projects', projectId, 'fileBlobs', blobId)).catch(() => undefined);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------------------------------------------------------------
// Purchase Material List & Foreman-Only OK Workflow
// -------------------------------------------------------------------------
export async function listPurchases(projectId: string): Promise<PurchaseItem[]> {
  const path = `projects/${projectId}/purchases`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'purchases'),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as PurchaseItem);
    setCachedPurchases(projectId, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEngineerPurchaseRequest(
  projectId: string,
  input: { itemName: string; quantity: number; unit: string; notes?: string },
  user: { uid: string; displayName: string }
): Promise<PurchaseItem> {
  const id = generateId('pur');
  const path = `projects/${projectId}/purchases/${id}`;
  try {
    const payload: Record<string, unknown> = {
      id,
      projectId,
      itemName: input.itemName.trim().slice(0, 200),
      quantity: Number(input.quantity),
      unit: input.unit.trim().slice(0, 40),
      source: 'engineer_request',
      status: 'pending',
      amount: 0,
      requestedBy: user.uid,
      requestedByName: user.displayName.slice(0, 120),
      purchasedBy: '',
      purchasedByName: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.notes?.trim()) {
      payload.notes = input.notes.trim().slice(0, 1000);
    }

    await setDoc(doc(db, 'projects', projectId, 'purchases', id), payload);
    const created = await getDoc(doc(db, 'projects', projectId, 'purchases', id));
    return created.data() as PurchaseItem;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createForemanManualPurchase(
  projectId: string,
  input: {
    itemName: string;
    quantity: number;
    unit: string;
    amount: number;
    vendorName?: string;
    notes?: string;
    receiptFile?: PreparedFilePayload | null;
  },
  foreman: { uid: string; displayName: string }
): Promise<PurchaseItem> {
  const id = generateId('pur');
  const path = `projects/${projectId}/purchases/${id}`;
  try {
    let receiptBlobId = '';
    let receiptFileName = '';
    if (input.receiptFile) {
      receiptBlobId = await storeFileBlob(projectId, 'purchases', input.receiptFile, foreman.uid);
      receiptFileName = input.receiptFile.fileName.slice(0, 200);
    }

    const payload: Record<string, unknown> = {
      id,
      projectId,
      itemName: input.itemName.trim().slice(0, 200),
      quantity: Number(input.quantity),
      unit: input.unit.trim().slice(0, 40),
      source: 'foreman_manual',
      status: 'ok',
      amount: Number(input.amount) || 0,
      requestedBy: foreman.uid,
      requestedByName: foreman.displayName.slice(0, 120),
      purchasedBy: foreman.uid,
      purchasedByName: foreman.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (input.notes?.trim()) payload.notes = input.notes.trim().slice(0, 1000);
    if (input.vendorName?.trim()) payload.vendorName = input.vendorName.trim().slice(0, 160);
    if (receiptBlobId) {
      payload.receiptBlobId = receiptBlobId;
      payload.receiptFileName = receiptFileName;
    }

    await setDoc(doc(db, 'projects', projectId, 'purchases', id), payload);
    const created = await getDoc(doc(db, 'projects', projectId, 'purchases', id));
    return created.data() as PurchaseItem;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markPurchaseOkByForeman(
  projectId: string,
  purchaseId: string,
  input: {
    amount: number;
    vendorName?: string;
    receiptFile?: PreparedFilePayload | null;
    existingReceiptBlobId?: string;
    existingReceiptFileName?: string;
  },
  foreman: { uid: string; displayName: string }
): Promise<void> {
  const path = `projects/${projectId}/purchases/${purchaseId}`;
  try {
    let receiptBlobId = input.existingReceiptBlobId || '';
    let receiptFileName = input.existingReceiptFileName || '';

    if (input.receiptFile) {
      receiptBlobId = await storeFileBlob(projectId, 'purchases', input.receiptFile, foreman.uid);
      receiptFileName = input.receiptFile.fileName.slice(0, 200);
    }

    const updatePayload: Record<string, unknown> = {
      status: 'ok',
      amount: Number(input.amount) || 0,
      vendorName: (input.vendorName || '').trim().slice(0, 160),
      receiptBlobId,
      receiptFileName,
      purchasedBy: foreman.uid,
      purchasedByName: foreman.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };

    await updateDoc(doc(db, 'projects', projectId, 'purchases', purchaseId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function attachPurchaseReceiptByForeman(
  projectId: string,
  purchaseId: string,
  input: {
    amount: number;
    vendorName?: string;
    receiptFile: PreparedFilePayload;
  },
  foremanUid: string
): Promise<void> {
  const path = `projects/${projectId}/purchases/${purchaseId}`;
  try {
    const receiptBlobId = await storeFileBlob(projectId, 'purchases', input.receiptFile, foremanUid);
    await updateDoc(doc(db, 'projects', projectId, 'purchases', purchaseId), {
      amount: Number(input.amount) || 0,
      vendorName: (input.vendorName || '').trim().slice(0, 160),
      receiptBlobId,
      receiptFileName: input.receiptFile.fileName.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -------------------------------------------------------------------------
// Daily Site Expenses & Running Counter
// -------------------------------------------------------------------------
export async function listDailyExpenses(projectId: string): Promise<DailyExpense[]> {
  const path = `projects/${projectId}/expenses`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'expenses'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as DailyExpense);
    setCachedExpenses(projectId, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createDailyExpense(
  projectId: string,
  input: {
    title: string;
    category: ExpenseCategory;
    amount: number;
    expenseDate: string;
    notes?: string;
    receiptFile?: PreparedFilePayload | null;
  },
  user: { uid: string; displayName: string; role: string }
): Promise<DailyExpense> {
  const id = generateId('exp');
  const path = `projects/${projectId}/expenses/${id}`;
  try {
    let receiptBlobId = '';
    let receiptFileName = '';
    if (input.receiptFile) {
      receiptBlobId = await storeFileBlob(projectId, 'expenses', input.receiptFile, user.uid);
      receiptFileName = input.receiptFile.fileName.slice(0, 200);
    }

    const payload: Record<string, unknown> = {
      id,
      projectId,
      title: input.title.trim().slice(0, 200),
      category: input.category,
      amount: Number(input.amount),
      expenseDate: input.expenseDate.trim().slice(0, 20),
      createdBy: user.uid,
      createdByName: user.displayName.slice(0, 120),
      createdByRole: user.role.slice(0, 40),
      createdAt: serverTimestamp(),
    };

    if (input.notes?.trim()) payload.notes = input.notes.trim().slice(0, 1000);
    if (receiptBlobId) {
      payload.receiptBlobId = receiptBlobId;
      payload.receiptFileName = receiptFileName;
    }

    await setDoc(doc(db, 'projects', projectId, 'expenses', id), payload);
    const created = await getDoc(doc(db, 'projects', projectId, 'expenses', id));
    return created.data() as DailyExpense;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteDailyExpense(
  projectId: string,
  expenseId: string,
  blobId?: string
): Promise<void> {
  const path = `projects/${projectId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'expenses', expenseId));
    if (blobId) {
      await deleteDoc(doc(db, 'projects', projectId, 'fileBlobs', blobId)).catch(() => undefined);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------------------------------------------------------------
// Separate Workshop Folder & Fabrication Photos
// -------------------------------------------------------------------------
export async function listWorkshopItems(projectId: string): Promise<WorkshopItem[]> {
  const path = `projects/${projectId}/workshopItems`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'workshopItems'),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as WorkshopItem);
    setCachedWorkshopItems(projectId, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createWorkshopItem(
  projectId: string,
  input: {
    itemName: string;
    specifications?: string;
    quantity: number;
    unit: string;
    referenceFile?: PreparedFilePayload | null;
    refExternalUrl?: string;
  },
  user: { uid: string; displayName: string }
): Promise<WorkshopItem> {
  const id = generateId('ws');
  const path = `projects/${projectId}/workshopItems/${id}`;
  try {
    let refBlobId = '';
    let refFileName = '';
    if (input.referenceFile) {
      refBlobId = await storeFileBlob(projectId, 'workshop', input.referenceFile, user.uid);
      refFileName = input.referenceFile.fileName.slice(0, 200);
    }

    const payload: Record<string, unknown> = {
      id,
      projectId,
      itemName: input.itemName.trim().slice(0, 200),
      quantity: Number(input.quantity),
      unit: input.unit.trim().slice(0, 40),
      status: 'pending',
      createdBy: user.uid,
      createdByName: user.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.specifications?.trim()) {
      payload.specifications = input.specifications.trim().slice(0, 1500);
    }
    if (refBlobId) {
      payload.refBlobId = refBlobId;
      payload.refFileName = refFileName;
    }
    if (input.refExternalUrl?.trim()) {
      payload.refExternalUrl = input.refExternalUrl.trim().slice(0, 500);
    }

    await setDoc(doc(db, 'projects', projectId, 'workshopItems', id), payload);
    const created = await getDoc(doc(db, 'projects', projectId, 'workshopItems', id));
    return created.data() as WorkshopItem;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function uploadWorkshopItemPhoto(
  projectId: string,
  itemId: string,
  input: {
    status: 'pending' | 'in_progress' | 'completed';
    photoFile?: PreparedFilePayload | null;
    existingPhotoBlobId?: string;
    existingPhotoFileName?: string;
    photoCaption?: string;
  },
  user: { uid: string; displayName: string }
): Promise<void> {
  const path = `projects/${projectId}/workshopItems/${itemId}`;
  try {
    let photoBlobId = input.existingPhotoBlobId || '';
    let photoFileName = input.existingPhotoFileName || '';

    if (input.photoFile) {
      photoBlobId = await storeFileBlob(projectId, 'workshop', input.photoFile, user.uid);
      photoFileName = input.photoFile.fileName.slice(0, 200);
    }

    const updatePayload: Record<string, unknown> = {
      status: input.status,
      photoCaption: (input.photoCaption || '').trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    };

    if (photoBlobId) {
      updatePayload.photoBlobId = photoBlobId;
      updatePayload.photoFileName = photoFileName;
      updatePayload.photoUploadedBy = user.uid;
      updatePayload.photoUploadedByName = user.displayName.slice(0, 120);
    }

    await updateDoc(doc(db, 'projects', projectId, 'workshopItems', itemId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -------------------------------------------------------------------------
// Live Project Chat & Picture/Item Comments
// -------------------------------------------------------------------------
export function subscribeProjectChat(
  projectId: string,
  onData: (messages: ChatMessage[]) => void
): () => void {
  const path = `projects/${projectId}/chatMessages`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(120));
  return onSnapshot(
    q,
    (snapshot) => {
      const msgs = snapshot.docs.map((d) => d.data() as ChatMessage);
      setCachedChatMessages(projectId, msgs);
      onData(msgs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function sendProjectChatMessage(
  projectId: string,
  input: {
    text: string;
    imageFile?: PreparedFilePayload | null;
    existingBlob?: { dataUrl: string; fileName: string; mimeType: string } | null;
    existingBlobId?: string;
    replyTo?: {
      messageId: string;
      senderName: string;
      text?: string;
      fileName?: string;
      blobId?: string;
    } | null;
    location?: {
      lat?: number;
      lng?: number;
      label: string;
    } | null;
    contact?: {
      name: string;
      phone: string;
    } | null;
  },
  user: { uid: string; displayName: string; role: string }
): Promise<void> {
  const id = generateId('msg');
  const path = `projects/${projectId}/chatMessages/${id}`;
  try {
    let imageBlobId = '';
    let imageFileName = '';
    let imageMimeType = '';
    if (input.imageFile) {
      imageBlobId = await storeFileBlob(projectId, 'chat', input.imageFile, user.uid);
      imageFileName = input.imageFile.fileName.slice(0, 200);
      imageMimeType = input.imageFile.mimeType.slice(0, 100);
    } else if (input.existingBlob) {
      imageBlobId = await storeFileBlob(
        projectId,
        'chat',
        {
          fileName: input.existingBlob.fileName,
          mimeType: input.existingBlob.mimeType,
          dataUrl: input.existingBlob.dataUrl,
          sizeBytes: input.existingBlob.dataUrl.length,
        },
        user.uid
      );
      imageFileName = input.existingBlob.fileName.slice(0, 200);
      imageMimeType = input.existingBlob.mimeType.slice(0, 100);
    } else if (input.existingBlobId) {
      const existing = await fetchFileBlob(projectId, input.existingBlobId);
      if (existing) {
        imageBlobId = await storeFileBlob(
          projectId,
          'chat',
          {
            fileName: existing.fileName,
            mimeType: existing.mimeType,
            dataUrl: existing.dataUrl,
            sizeBytes: existing.dataUrl.length,
          },
          user.uid
        );
        imageFileName = existing.fileName.slice(0, 200);
        imageMimeType = existing.mimeType.slice(0, 100);
      }
    }

    const payload: Record<string, unknown> = {
      id,
      projectId,
      text: input.text.trim().slice(0, 2000),
      senderUid: user.uid,
      senderName: user.displayName.slice(0, 120),
      senderRole: user.role.slice(0, 40),
      createdAt: serverTimestamp(),
    };
    if (imageBlobId) {
      payload.imageBlobId = imageBlobId;
      payload.imageFileName = imageFileName;
      if (imageMimeType) payload.imageMimeType = imageMimeType;
    }
    if (input.replyTo) {
      payload.replyToMessageId = input.replyTo.messageId.slice(0, 128);
      payload.replyToSenderName = input.replyTo.senderName.slice(0, 120);
      if (input.replyTo.text?.trim()) {
        payload.replyToText = input.replyTo.text.trim().slice(0, 300);
      }
      if (input.replyTo.fileName?.trim()) {
        payload.replyToFileName = input.replyTo.fileName.trim().slice(0, 200);
      }
      if (input.replyTo.blobId?.trim()) {
        payload.replyToBlobId = input.replyTo.blobId.trim().slice(0, 128);
      }
    }
    if (input.location) {
      if (typeof input.location.lat === 'number' && !Number.isNaN(input.location.lat)) {
        payload.locationLat = input.location.lat;
      }
      if (typeof input.location.lng === 'number' && !Number.isNaN(input.location.lng)) {
        payload.locationLng = input.location.lng;
      }
      if (input.location.label.trim()) {
        payload.locationLabel = input.location.label.trim().slice(0, 200);
      }
    }
    if (input.contact) {
      if (input.contact.name.trim()) {
        payload.contactName = input.contact.name.trim().slice(0, 120);
      }
      if (input.contact.phone.trim()) {
        payload.contactPhone = input.contact.phone.trim().slice(0, 40);
      }
    }

    await setDoc(doc(db, 'projects', projectId, 'chatMessages', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listSelectableProjectPics(
  projectId: string,
  effectiveRole: EffectiveRole
): Promise<SelectableProjectPic[]> {
  const files: SelectableProjectPic[] = [];

  const folderConfigs: { folder: DocFolder; label: string }[] = [
    { folder: 'site_pictures', label: 'Daily Site Picture' },
    { folder: 'variation_drawings', label: 'Variation Drawing' },
    { folder: 'drawings', label: 'Drawing' },
    { folder: 'boq', label: 'BOQ File' },
    { folder: 'snag_list', label: 'Snag List' },
    { folder: 'ntg_forms', label: 'NTG Form' },
    { folder: 'handover_letters', label: 'Handover Letter' },
  ];

  const allowedFolders = folderConfigs.filter((cfg) => canAccessTab(effectiveRole, cfg.folder));

  const docResults = await Promise.all(
    allowedFolders.map(async (cfg) => {
      const docs = await listDocumentsByFolder(projectId, cfg.folder);
      return { label: cfg.label, docs };
    })
  );

  for (const group of docResults) {
    for (const d of group.docs) {
      if (d.blobId) {
        files.push({
          id: `doc_${d.id}`,
          blobId: d.blobId,
          title: d.title,
          sourceLabel: group.label,
          fileName: d.fileName,
          mimeType: d.mimeType,
          entryDate: d.entryDate,
        });
      }
    }
  }

  if (canAccessTab(effectiveRole, 'workshop')) {
    const workshopItems = await listWorkshopItems(projectId);
    for (const w of workshopItems) {
      if (w.photoBlobId) {
        files.push({
          id: `ws_photo_${w.id}`,
          blobId: w.photoBlobId,
          title: `Workshop: ${w.itemName}`,
          sourceLabel: 'Workshop Photo',
          fileName: w.photoFileName,
          mimeType: 'image/jpeg',
        });
      }
      if (w.refBlobId) {
        files.push({
          id: `ws_ref_${w.id}`,
          blobId: w.refBlobId,
          title: `Workshop Ref: ${w.itemName}`,
          sourceLabel: 'Workshop Reference',
          fileName: w.refFileName,
        });
      }
    }
  }

  if (canAccessTab(effectiveRole, 'purchases')) {
    const purchases = await listPurchases(projectId);
    for (const p of purchases) {
      if (p.receiptBlobId) {
        files.push({
          id: `pur_${p.id}`,
          blobId: p.receiptBlobId,
          title: `Purchase Receipt: ${p.itemName}`,
          sourceLabel: 'Purchase Receipt',
          fileName: p.receiptFileName,
        });
      }
    }
  }

  if (canAccessTab(effectiveRole, 'expenses')) {
    const expenses = await listDailyExpenses(projectId);
    for (const e of expenses) {
      if (e.receiptBlobId) {
        files.push({
          id: `exp_${e.id}`,
          blobId: e.receiptBlobId,
          title: `Expense Receipt: ${e.title}`,
          sourceLabel: 'Expense Receipt',
          fileName: e.receiptFileName,
          entryDate: e.expenseDate,
        });
      }
    }
  }

  return files;
}

export async function deleteProjectChatMessage(
  projectId: string,
  messageId: string,
  imageBlobId?: string
): Promise<void> {
  const path = `projects/${projectId}/chatMessages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'chatMessages', messageId));
    if (imageBlobId) {
      await deleteDoc(doc(db, 'projects', projectId, 'fileBlobs', imageBlobId)).catch(
        () => undefined
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeItemComments(
  projectId: string,
  targetId: string,
  onData: (comments: ItemComment[]) => void
): () => void {
  const path = `projects/${projectId}/comments`;
  const q = query(
    collection(db, path),
    where('targetId', '==', targetId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as ItemComment);
      items.sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() || Date.now();
        const tb = b.createdAt?.toMillis?.() || Date.now();
        return ta - tb;
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addItemComment(
  projectId: string,
  input: {
    targetType: CommentTargetType;
    targetId: string;
    targetTitle?: string;
    blobId?: string;
    text: string;
  },
  user: { uid: string; displayName: string; role: string }
): Promise<void> {
  const id = generateId('cmt');
  const path = `projects/${projectId}/comments/${id}`;
  try {
    const payload: Record<string, unknown> = {
      id,
      projectId,
      targetType: input.targetType,
      targetId: input.targetId,
      text: input.text.trim().slice(0, 1500),
      authorUid: user.uid,
      authorName: user.displayName.slice(0, 120),
      authorRole: user.role.slice(0, 40),
      createdAt: serverTimestamp(),
    };
    if (input.targetTitle?.trim()) {
      payload.targetTitle = input.targetTitle.trim().slice(0, 200);
    }
    if (input.blobId?.trim()) {
      payload.blobId = input.blobId.trim().slice(0, 128);
    }

    await setDoc(doc(db, 'projects', projectId, 'comments', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteItemComment(projectId: string, commentId: string): Promise<void> {
  const path = `projects/${projectId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const WELCOME_SLIDE_IDS: WelcomeSlideId[] = ['slide_1', 'slide_2', 'slide_3'];

export async function listWelcomeSlides(): Promise<WelcomeSlide[]> {
  try {
    const snaps = await Promise.all(
      WELCOME_SLIDE_IDS.map((slideId) => getDoc(doc(db, 'welcomeSlides', slideId)))
    );
    const slides = snaps
      .filter((s) => s.exists())
      .map((s) => s.data() as WelcomeSlide)
      .sort((a, b) => a.order - b.order);
    setCachedWelcomeSlides(slides);
    return slides;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'welcomeSlides');
  }
}

export async function saveWelcomeSlide(
  slideId: WelcomeSlideId,
  order: 1 | 2 | 3,
  input: {
    file: PreparedFilePayload;
    caption?: string;
  },
  adminUid: string
): Promise<WelcomeSlide> {
  const path = `welcomeSlides/${slideId}`;
  try {
    const payload: Record<string, unknown> = {
      id: slideId,
      order,
      imageDataUrl: input.file.dataUrl,
      fileName: input.file.fileName.slice(0, 200),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };
    if (input.caption?.trim()) {
      payload.caption = input.caption.trim().slice(0, 120);
    }
    await setDoc(doc(db, 'welcomeSlides', slideId), payload);
    const snap = await getDoc(doc(db, 'welcomeSlides', slideId));
    return snap.data() as WelcomeSlide;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateWelcomeSlideCaption(
  slideId: WelcomeSlideId,
  caption: string,
  adminUid: string
): Promise<WelcomeSlide> {
  const path = `welcomeSlides/${slideId}`;
  try {
    await updateDoc(doc(db, 'welcomeSlides', slideId), {
      caption: caption.trim().slice(0, 120),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'welcomeSlides', slideId));
    return snap.data() as WelcomeSlide;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWelcomeSlide(slideId: WelcomeSlideId): Promise<void> {
  const path = `welcomeSlides/${slideId}`;
  try {
    await deleteDoc(doc(db, 'welcomeSlides', slideId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
