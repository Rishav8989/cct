'use client';

import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { normalizeCapiCategory, sanitizeCapiEntryPayload } from './capiLogic';
import {
  BLUEPRINT_LIMITS,
  emailToAssignmentId,
  isBootstrappedSuperUserEmail,
  sanitizeAgentPayload,
} from './cctLogic';
import { EXPENSE_LIMITS, getSafeProofHref } from './expenseLogic';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  ALL_STATES_SCOPE,
  DEFAULT_STATE,
  hasNationalAccess,
  isNationalScope,
  isStateLeadership,
  normalizeIndianState,
} from './indiaStates';
import {
  buildMorningUpdateId,
  sanitizeMorningUpdateRemarkPayload,
} from './morningUpdateLogic';
import {
  getSafeQuestionnaireLink,
  normalizePlanningPriority,
  normalizePlanningSurveyStatus,
  normalizeQuestionnaireQc,
  normalizeQuestionnaireStatus,
  sanitizePlanningEntryPayload,
} from './planningLogic';
import type {
  AgentRecord,
  AllowanceRecord,
  AllowanceType,
  AttendanceStatus,
  CapiInputEntry,
  CustomSheetTab,
  ExpenseStatus,
  MorningUpdateRemarkRecord,
  PlanningSheetEntry,
  ProofType,
  ReimbursementCategory,
  ReimbursementRecord,
  RoleAssignment,
  SheetWorkbookType,
  UserProfile,
  UserRole,
} from './types';
import { sanitizeCustomSheetTabPayload } from './workbookLogic';

function parseRoleValue(raw: unknown): UserRole {
  if (raw === 'super_admin' || raw === 'state_head' || raw === 'coordinator') {
    return raw;
  }
  return 'coordinator';
}

export async function ensureUserProfileAndRole(user: User): Promise<UserProfile> {
  const email = (user.email ?? '').trim().toLowerCase();
  const displayName = (user.displayName || email.split('@')[0] || 'User').slice(
    0,
    BLUEPRINT_LIMITS.displayNameMax,
  );
  const userRef = doc(db, 'users', user.uid);
  const isBootstrappedSuper = isBootstrappedSuperUserEmail(email);

  let resolvedRole: UserRole = isBootstrappedSuper ? 'super_admin' : 'coordinator';
  let resolvedState: string = isBootstrappedSuper ? ALL_STATES_SCOPE : DEFAULT_STATE;
  let resolvedCoordinatorName = isBootstrappedSuper ? 'Super User' : '';
  let resolvedCapiAccess = isBootstrappedSuper;
  let resolvedPlanningEdit = isBootstrappedSuper;
  let hasActiveAssignment = false;

  if (email) {
    const assignmentId = emailToAssignmentId(email);
    const assignmentPath = `roleAssignments/${assignmentId}`;
    try {
      const assignmentSnap = await getDoc(doc(db, 'roleAssignments', assignmentId));
      if (assignmentSnap.exists()) {
        const data = assignmentSnap.data();
        if (data.active === true) {
          hasActiveAssignment = true;
          resolvedRole = isBootstrappedSuper ? 'super_admin' : parseRoleValue(data.role);
          resolvedState =
            resolvedRole === 'super_admin' ||
            (resolvedRole === 'state_head' && isNationalScope(String(data.state ?? '')))
              ? ALL_STATES_SCOPE
              : normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE);
          resolvedCoordinatorName = String(data.coordinatorName ?? '');
          resolvedCapiAccess =
            resolvedRole === 'super_admin'
              ? true
              : resolvedRole === 'state_head'
                ? data.canAccessCapiSheet !== false
                : data.canAccessCapiSheet === true;
          resolvedPlanningEdit =
            resolvedRole === 'super_admin'
              ? true
              : resolvedRole === 'state_head'
                ? data.canEditPlanningSheet !== false
                : data.canEditPlanningSheet === true;
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, assignmentPath);
    }
  }

  const userPath = `users/${user.uid}`;
  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email: (user.email ?? 'unknown@example.com').slice(0, BLUEPRINT_LIMITS.emailMax),
        displayName,
        role: resolvedRole,
        state: resolvedState,
        coordinatorName: resolvedCoordinatorName,
        canAccessCapiSheet: resolvedCapiAccess,
        canEditPlanningSheet: resolvedPlanningEdit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        uid: user.uid,
        email: user.email ?? '',
        displayName,
        role: resolvedRole,
        state: resolvedState,
        coordinatorName: resolvedCoordinatorName,
        canAccessCapiSheet: resolvedCapiAccess,
        canEditPlanningSheet: resolvedPlanningEdit,
      };
    }

    const existing = existingSnap.data();
    const effectiveRole: UserRole = isBootstrappedSuper
      ? 'super_admin'
      : hasActiveAssignment
        ? resolvedRole
        : parseRoleValue(existing.role);

    const effectiveState: string = isBootstrappedSuper
      ? ALL_STATES_SCOPE
      : hasActiveAssignment
        ? resolvedState
        : effectiveRole === 'super_admin' ||
            (effectiveRole === 'state_head' && isNationalScope(String(existing.state ?? '')))
          ? ALL_STATES_SCOPE
          : normalizeIndianState(String(existing.state ?? ''), DEFAULT_STATE);

    const effectiveCoordinator = isBootstrappedSuper
      ? String(existing.coordinatorName || 'Super User')
      : hasActiveAssignment
        ? resolvedCoordinatorName
        : String(existing.coordinatorName ?? '');

    const effectiveCapiAccess =
      isBootstrappedSuper || effectiveRole === 'super_admin'
        ? true
        : hasActiveAssignment
          ? resolvedCapiAccess
          : effectiveRole === 'state_head'
            ? existing.canAccessCapiSheet !== false
            : false;

    const effectivePlanningEdit =
      isBootstrappedSuper || effectiveRole === 'super_admin'
        ? true
        : hasActiveAssignment
          ? resolvedPlanningEdit
          : effectiveRole === 'state_head'
            ? existing.canEditPlanningSheet !== false
            : false;

    if (
      (isBootstrappedSuper || hasActiveAssignment) &&
      (existing.role !== effectiveRole ||
        existing.state !== effectiveState ||
        existing.coordinatorName !== effectiveCoordinator ||
        Boolean(existing.canAccessCapiSheet) !== effectiveCapiAccess ||
        Boolean(existing.canEditPlanningSheet) !== effectivePlanningEdit)
    ) {
      await updateDoc(userRef, {
        role: effectiveRole,
        state: effectiveState,
        coordinatorName: effectiveCoordinator,
        canAccessCapiSheet: effectiveCapiAccess,
        canEditPlanningSheet: effectivePlanningEdit,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid: user.uid,
      email: String(existing.email ?? user.email ?? ''),
      displayName: String(existing.displayName ?? displayName),
      role: effectiveRole,
      state: effectiveState,
      coordinatorName: effectiveCoordinator,
      canAccessCapiSheet: effectiveCapiAccess,
      canEditPlanningSheet: effectivePlanningEdit,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function fetchScopedAgents(
  role: UserRole,
  coordinatorName: string,
  assignedState: string = ALL_STATES_SCOPE,
): Promise<AgentRecord[]> {
  const path = 'agents';
  try {
    if (role === 'coordinator' && (!coordinatorName.trim() || !assignedState.trim())) {
      return [];
    }

    const normalizedState = normalizeIndianState(assignedState, DEFAULT_STATE);
    const q = hasNationalAccess(role, assignedState)
      ? query(collection(db, 'agents'), limit(1000))
      : isStateLeadership(role)
        ? query(
            collection(db, 'agents'),
            where('state', '==', normalizedState),
            limit(500),
          )
        : query(
            collection(db, 'agents'),
            where('state', '==', normalizedState),
            where('coordinatorName', '==', coordinatorName.trim()),
            limit(500),
          );

    const snapshot = await getDocs(q);
    const items: AgentRecord[] = snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        state: normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE),
        srNo: Number(data.srNo ?? 0),
        employeeCode: String(data.employeeCode ?? ''),
        teamCode: String(data.teamCode ?? ''),
        agentName: String(data.agentName ?? ''),
        status: (data.status as AgentRecord['status']) ?? '',
        projectArea: String(data.projectArea ?? ''),
        levels: (data.levels as AgentRecord['levels']) ?? '',
        reJoiningDate: String(data.reJoiningDate ?? ''),
        exitDate: String(data.exitDate ?? ''),
        coordinatorName: String(data.coordinatorName ?? ''),
        attendance: (data.attendance as Record<string, AttendanceStatus>) ?? {},
        additionalRemark: String(data.additionalRemark ?? ''),
        pendingContract: Number(data.pendingContract ?? 0) === 1 ? 1 : 0,
        updatedByUid: String(data.updatedByUid ?? ''),
      };
    });

    return items.sort((a, b) => a.srNo - b.srNo);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateAgentAttendanceAndRemark(
  agentId: string,
  attendance: Record<string, AttendanceStatus>,
  additionalRemark: string,
  uid: string,
): Promise<void> {
  const path = `agents/${agentId}`;
  try {
    await updateDoc(doc(db, 'agents', agentId), {
      attendance,
      additionalRemark: additionalRemark.trim().slice(0, BLUEPRINT_LIMITS.remarkMax),
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAgentByStateHead(
  agent: AgentRecord,
  uid: string,
  isNew: boolean,
): Promise<void> {
  const path = `agents/${agent.id}`;
  const payload = sanitizeAgentPayload({ ...agent, updatedByUid: uid });
  try {
    if (isNew) {
      await setDoc(doc(db, 'agents', agent.id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'agents', agent.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteAgentByStateHead(agentId: string): Promise<void> {
  const path = `agents/${agentId}`;
  try {
    await deleteDoc(doc(db, 'agents', agentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importAgentsBatchToFirestore(
  agents: AgentRecord[],
  uid: string,
): Promise<number> {
  const path = 'agents';
  try {
    let imported = 0;
    const chunkSize = 400;
    for (let i = 0; i < agents.length; i += chunkSize) {
      const chunk = agents.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const agent of chunk) {
        const sanitized = sanitizeAgentPayload({ ...agent, updatedByUid: uid });
        const ref = doc(db, 'agents', agent.id);
        batch.set(ref, {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        imported++;
      }
      await batch.commit();
    }
    return imported;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchRoleAssignments(
  assignedState: string = ALL_STATES_SCOPE,
): Promise<RoleAssignment[]> {
  const path = 'roleAssignments';
  try {
    const q = isNationalScope(assignedState)
      ? query(collection(db, 'roleAssignments'), limit(300))
      : query(
          collection(db, 'roleAssignments'),
          where('state', '==', normalizeIndianState(assignedState, DEFAULT_STATE)),
          limit(200),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const role = parseRoleValue(data.role);
      const stateVal =
        role === 'super_admin' || (role === 'state_head' && isNationalScope(String(data.state ?? '')))
          ? ALL_STATES_SCOPE
          : normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE);
      return {
        id: d.id,
        email: String(data.email ?? ''),
        role,
        state: stateVal,
        coordinatorName: String(data.coordinatorName ?? ''),
        active: Boolean(data.active),
        canAccessCapiSheet:
          role === 'super_admin'
            ? true
            : role === 'state_head'
              ? data.canAccessCapiSheet !== false
              : data.canAccessCapiSheet === true,
        canEditPlanningSheet:
          role === 'super_admin'
            ? true
            : role === 'state_head'
              ? data.canEditPlanningSheet !== false
              : data.canEditPlanningSheet === true,
        assignedByUid: String(data.assignedByUid ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoleAssignment(
  email: string,
  role: UserRole,
  state: string,
  coordinatorName: string,
  active: boolean,
  uid: string,
  canAccessCapiSheet: boolean = false,
  canEditPlanningSheet: boolean = false,
): Promise<RoleAssignment> {
  const cleanEmail = email.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax);
  const id = emailToAssignmentId(cleanEmail);
  const path = `roleAssignments/${id}`;
  const cleanState =
    role === 'super_admin' || (role === 'state_head' && isNationalScope(state))
      ? ALL_STATES_SCOPE
      : normalizeIndianState(state, DEFAULT_STATE).slice(0, BLUEPRINT_LIMITS.stateMax);
  const effectiveCapiAccess = role === 'super_admin' ? true : Boolean(canAccessCapiSheet);
  const effectivePlanningEdit = role === 'super_admin' ? true : Boolean(canEditPlanningSheet);

  try {
    const ref = doc(db, 'roleAssignments', id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        email: cleanEmail,
        role,
        state: cleanState,
        coordinatorName: coordinatorName.trim().slice(0, BLUEPRINT_LIMITS.coordinatorNameMax),
        active,
        canAccessCapiSheet: effectiveCapiAccess,
        canEditPlanningSheet: effectivePlanningEdit,
        assignedByUid: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: cleanEmail,
        role,
        state: cleanState,
        coordinatorName: coordinatorName.trim().slice(0, BLUEPRINT_LIMITS.coordinatorNameMax),
        active,
        canAccessCapiSheet: effectiveCapiAccess,
        canEditPlanningSheet: effectivePlanningEdit,
        assignedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id,
      email: cleanEmail,
      role,
      state: cleanState,
      coordinatorName: coordinatorName.trim(),
      active,
      canAccessCapiSheet: effectiveCapiAccess,
      canEditPlanningSheet: effectivePlanningEdit,
      assignedByUid: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeRoleAssignment(assignmentId: string): Promise<void> {
  const path = `roleAssignments/${assignmentId}`;
  try {
    await deleteDoc(doc(db, 'roleAssignments', assignmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchScopedReimbursements(
  role: UserRole,
  coordinatorName: string,
  assignedState: string = ALL_STATES_SCOPE,
): Promise<ReimbursementRecord[]> {
  const path = 'reimbursements';
  try {
    if (role === 'coordinator' && (!coordinatorName.trim() || !assignedState.trim())) return [];
    const normalizedState = normalizeIndianState(assignedState, DEFAULT_STATE);
    const q = hasNationalAccess(role, assignedState)
      ? query(collection(db, 'reimbursements'), limit(500))
      : isStateLeadership(role)
        ? query(
            collection(db, 'reimbursements'),
            where('state', '==', normalizedState),
            limit(500),
          )
        : query(
            collection(db, 'reimbursements'),
            where('state', '==', normalizedState),
            where('coordinatorName', '==', coordinatorName.trim()),
            limit(500),
          );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          state: normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE),
          coordinatorName: String(data.coordinatorName ?? ''),
          agentCode: String(data.agentCode ?? ''),
          agentName: String(data.agentName ?? ''),
          teamCode: String(data.teamCode ?? ''),
          category: (data.category as ReimbursementCategory) ?? 'Other',
          expenseDate: String(data.expenseDate ?? ''),
          amount: Number(data.amount ?? 0),
          description: String(data.description ?? ''),
          receiptRef: String(data.receiptRef ?? ''),
          proofUrl: getSafeProofHref(String(data.proofUrl ?? '')),
          proofType: (data.proofType === 'upload' || data.proofType === 'link'
            ? data.proofType
            : '') as ProofType,
          proofName: String(data.proofName ?? ''),
          status: (data.status as ExpenseStatus) ?? 'Pending',
          reviewNote: String(data.reviewNote ?? ''),
          submittedByUid: String(data.submittedByUid ?? ''),
        };
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createReimbursementInFirestore(
  record: ReimbursementRecord,
  uid: string,
): Promise<void> {
  const path = `reimbursements/${record.id}`;
  const safeProofUrl = getSafeProofHref(record.proofUrl);
  const safeProofType: ProofType = safeProofUrl
    ? record.proofType === 'upload' || record.proofType === 'link'
      ? record.proofType
      : 'link'
    : '';
  const cleanState = normalizeIndianState(record.state, DEFAULT_STATE).slice(
    0,
    BLUEPRINT_LIMITS.stateMax,
  );

  try {
    await setDoc(doc(db, 'reimbursements', record.id), {
      state: cleanState,
      coordinatorName: record.coordinatorName.trim().slice(0, BLUEPRINT_LIMITS.coordinatorNameMax),
      agentCode: record.agentCode.trim().slice(0, BLUEPRINT_LIMITS.employeeCodeMax),
      agentName: record.agentName.trim().slice(0, BLUEPRINT_LIMITS.agentNameMax),
      teamCode: record.teamCode.trim().slice(0, BLUEPRINT_LIMITS.teamCodeMax),
      category: record.category,
      expenseDate: record.expenseDate.trim().slice(0, BLUEPRINT_LIMITS.dateMax),
      amount: Math.min(EXPENSE_LIMITS.maxAmount, Math.max(1, Number(record.amount))),
      description: record.description.trim().slice(0, EXPENSE_LIMITS.descriptionMax),
      receiptRef: record.receiptRef.trim().slice(0, EXPENSE_LIMITS.receiptRefMax),
      proofUrl: safeProofUrl.slice(0, EXPENSE_LIMITS.proofUrlMax),
      proofType: safeProofType,
      proofName: (record.proofName ?? '').trim().slice(0, EXPENSE_LIMITS.proofNameMax),
      status: record.status,
      reviewNote: record.reviewNote.trim().slice(0, EXPENSE_LIMITS.reviewNoteMax),
      submittedByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewReimbursementInFirestore(
  claimId: string,
  status: ExpenseStatus,
  reviewNote: string,
): Promise<void> {
  const path = `reimbursements/${claimId}`;
  try {
    await updateDoc(doc(db, 'reimbursements', claimId), {
      status,
      reviewNote: reviewNote.trim().slice(0, EXPENSE_LIMITS.reviewNoteMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReimbursementInFirestore(claimId: string): Promise<void> {
  const path = `reimbursements/${claimId}`;
  try {
    await deleteDoc(doc(db, 'reimbursements', claimId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchScopedAllowances(
  role: UserRole,
  coordinatorName: string,
  assignedState: string = ALL_STATES_SCOPE,
): Promise<AllowanceRecord[]> {
  const path = 'allowances';
  try {
    if (role === 'coordinator' && (!coordinatorName.trim() || !assignedState.trim())) return [];
    const normalizedState = normalizeIndianState(assignedState, DEFAULT_STATE);
    const q = hasNationalAccess(role, assignedState)
      ? query(collection(db, 'allowances'), limit(500))
      : isStateLeadership(role)
        ? query(
            collection(db, 'allowances'),
            where('state', '==', normalizedState),
            limit(500),
          )
        : query(
            collection(db, 'allowances'),
            where('state', '==', normalizedState),
            where('coordinatorName', '==', coordinatorName.trim()),
            limit(500),
          );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          state: normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE),
          coordinatorName: String(data.coordinatorName ?? ''),
          agentCode: String(data.agentCode ?? ''),
          agentName: String(data.agentName ?? ''),
          teamCode: String(data.teamCode ?? ''),
          allowanceType: (data.allowanceType as AllowanceType) ?? 'Daily Field Allowance',
          effectiveDate: String(data.effectiveDate ?? ''),
          amount: Number(data.amount ?? 0),
          notes: String(data.notes ?? ''),
          proofUrl: getSafeProofHref(String(data.proofUrl ?? '')),
          proofType: (data.proofType === 'upload' || data.proofType === 'link'
            ? data.proofType
            : '') as ProofType,
          proofName: String(data.proofName ?? ''),
          status: (data.status as ExpenseStatus) ?? 'Pending',
          reviewNote: String(data.reviewNote ?? ''),
          submittedByUid: String(data.submittedByUid ?? ''),
        };
      })
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAllowanceInFirestore(
  record: AllowanceRecord,
  uid: string,
): Promise<void> {
  const path = `allowances/${record.id}`;
  const safeProofUrl = getSafeProofHref(record.proofUrl);
  const safeProofType: ProofType = safeProofUrl
    ? record.proofType === 'upload' || record.proofType === 'link'
      ? record.proofType
      : 'link'
    : '';
  const cleanState = normalizeIndianState(record.state, DEFAULT_STATE).slice(
    0,
    BLUEPRINT_LIMITS.stateMax,
  );

  try {
    await setDoc(doc(db, 'allowances', record.id), {
      state: cleanState,
      coordinatorName: record.coordinatorName.trim().slice(0, BLUEPRINT_LIMITS.coordinatorNameMax),
      agentCode: record.agentCode.trim().slice(0, BLUEPRINT_LIMITS.employeeCodeMax),
      agentName: record.agentName.trim().slice(0, BLUEPRINT_LIMITS.agentNameMax),
      teamCode: record.teamCode.trim().slice(0, BLUEPRINT_LIMITS.teamCodeMax),
      allowanceType: record.allowanceType,
      effectiveDate: record.effectiveDate.trim().slice(0, BLUEPRINT_LIMITS.dateMax),
      amount: Math.min(EXPENSE_LIMITS.maxAmount, Math.max(1, Number(record.amount))),
      notes: record.notes.trim().slice(0, EXPENSE_LIMITS.notesMax),
      proofUrl: safeProofUrl.slice(0, EXPENSE_LIMITS.proofUrlMax),
      proofType: safeProofType,
      proofName: (record.proofName ?? '').trim().slice(0, EXPENSE_LIMITS.proofNameMax),
      status: record.status,
      reviewNote: record.reviewNote.trim().slice(0, EXPENSE_LIMITS.reviewNoteMax),
      submittedByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewAllowanceInFirestore(
  allowanceId: string,
  status: ExpenseStatus,
  reviewNote: string,
): Promise<void> {
  const path = `allowances/${allowanceId}`;
  try {
    await updateDoc(doc(db, 'allowances', allowanceId), {
      status,
      reviewNote: reviewNote.trim().slice(0, EXPENSE_LIMITS.reviewNoteMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAllowanceInFirestore(allowanceId: string): Promise<void> {
  const path = `allowances/${allowanceId}`;
  try {
    await deleteDoc(doc(db, 'allowances', allowanceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchScopedMorningUpdates(
  role: UserRole,
  coordinatorName: string,
  assignedState: string = ALL_STATES_SCOPE,
): Promise<MorningUpdateRemarkRecord[]> {
  const path = 'morningUpdates';
  try {
    if (role === 'coordinator' && (!coordinatorName.trim() || !assignedState.trim())) return [];
    const normalizedState = normalizeIndianState(assignedState, DEFAULT_STATE);
    const q = hasNationalAccess(role, assignedState)
      ? query(collection(db, 'morningUpdates'), limit(500))
      : isStateLeadership(role)
        ? query(
            collection(db, 'morningUpdates'),
            where('state', '==', normalizedState),
            limit(500),
          )
        : query(
            collection(db, 'morningUpdates'),
            where('state', '==', normalizedState),
            where('coordinatorName', '==', coordinatorName.trim()),
            limit(500),
          );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        state: normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE),
        updateDate: String(data.updateDate ?? ''),
        teamCode: String(data.teamCode ?? ''),
        coordinatorName: String(data.coordinatorName ?? ''),
        operationalRemarks: String(data.operationalRemarks ?? ''),
        updatedByUid: String(data.updatedByUid ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMorningUpdateRemarkInFirestore(
  input: {
    state: string;
    updateDate: string;
    teamCode: string;
    coordinatorName: string;
    operationalRemarks: string;
  },
  uid: string,
): Promise<MorningUpdateRemarkRecord> {
  const sanitized = sanitizeMorningUpdateRemarkPayload({
    ...input,
    updatedByUid: uid,
  });
  const id = buildMorningUpdateId(sanitized.state, sanitized.updateDate, sanitized.teamCode);
  const path = `morningUpdates/${id}`;
  try {
    const ref = doc(db, 'morningUpdates', id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        operationalRemarks: sanitized.operationalRemarks,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id,
      ...sanitized,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchScopedCapiEntries(
  role: UserRole,
  assignedState: string = ALL_STATES_SCOPE,
  canAccessCapiSheet: boolean = false,
): Promise<CapiInputEntry[]> {
  const path = 'capiInputEntries';
  try {
    if (role !== 'super_admin' && !canAccessCapiSheet) {
      return [];
    }
    const normalizedState = normalizeIndianState(assignedState, DEFAULT_STATE);
    const q = hasNationalAccess(role, assignedState)
      ? query(collection(db, 'capiInputEntries'), limit(2000))
      : query(
          collection(db, 'capiInputEntries'),
          where('state', '==', normalizedState),
          limit(1500),
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          state: normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE),
          acNo: Number(data.acNo ?? 1),
          acName: String(data.acName ?? ''),
          caste: String(data.caste ?? ''),
          category: normalizeCapiCategory(String(data.category ?? '')),
          castePercentage: Number(data.castePercentage ?? 0),
          totalVoterByCaste: Number(data.totalVoterByCaste ?? 0),
          totalVotersPerAc: Number(data.totalVotersPerAc ?? 0),
          updatedByUid: String(data.updatedByUid ?? ''),
        };
      })
      .sort((a, b) =>
        a.acNo !== b.acNo ? a.acNo - b.acNo : b.castePercentage - a.castePercentage,
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCapiEntryInFirestore(
  entry: CapiInputEntry,
  uid: string,
  isNew: boolean,
): Promise<void> {
  const path = `capiInputEntries/${entry.id}`;
  const payload = sanitizeCapiEntryPayload({ ...entry, updatedByUid: uid });
  try {
    const ref = doc(db, 'capiInputEntries', entry.id);
    if (isNew) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        acNo: payload.acNo,
        acName: payload.acName,
        caste: payload.caste,
        category: payload.category,
        castePercentage: payload.castePercentage,
        totalVoterByCaste: payload.totalVoterByCaste,
        totalVotersPerAc: payload.totalVotersPerAc,
        updatedByUid: payload.updatedByUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCapiEntryInFirestore(entryId: string): Promise<void> {
  const path = `capiInputEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'capiInputEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importCapiEntriesBatchToFirestore(
  entries: CapiInputEntry[],
  uid: string,
): Promise<number> {
  const path = 'capiInputEntries';
  try {
    let imported = 0;
    const chunkSize = 400;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const chunk = entries.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const sanitized = sanitizeCapiEntryPayload({ ...entry, updatedByUid: uid });
        const ref = doc(db, 'capiInputEntries', entry.id);
        batch.set(ref, {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        imported++;
      }
      await batch.commit();
    }
    return imported;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAcTotalVotersInFirestore(
  entriesToUpdate: CapiInputEntry[],
  uid: string,
): Promise<void> {
  const path = 'capiInputEntries';
  try {
    const chunkSize = 400;
    for (let i = 0; i < entriesToUpdate.length; i += chunkSize) {
      const chunk = entriesToUpdate.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const sanitized = sanitizeCapiEntryPayload({ ...entry, updatedByUid: uid });
        const ref = doc(db, 'capiInputEntries', entry.id);
        batch.update(ref, {
          acName: sanitized.acName,
          totalVotersPerAc: sanitized.totalVotersPerAc,
          totalVoterByCaste: sanitized.totalVoterByCaste,
          updatedByUid: sanitized.updatedByUid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchScopedPlanningEntries(
  role: UserRole,
  assignedState: string = ALL_STATES_SCOPE,
): Promise<PlanningSheetEntry[]> {
  const path = 'planningEntries';
  try {
    const normalizedState = normalizeIndianState(assignedState, DEFAULT_STATE);
    const q = hasNationalAccess(role, assignedState)
      ? query(collection(db, 'planningEntries'), limit(1000))
      : query(
          collection(db, 'planningEntries'),
          where('state', '==', normalizedState),
          limit(500),
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          state: normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE),
          srNo: Number(data.srNo ?? 0),
          zone: String(data.zone ?? ''),
          district: String(data.district ?? ''),
          pcNo: Number(data.pcNo ?? 0),
          pcName: String(data.pcName ?? ''),
          acNo: Number(data.acNo ?? 1),
          acName: String(data.acName ?? ''),
          priority: normalizePlanningPriority(String(data.priority ?? '')),
          sequence: Number(data.sequence ?? 0),
          teamCode: String(data.teamCode ?? ''),
          coordinator: String(data.coordinator ?? ''),
          teamStrength: Number(data.teamStrength ?? 0),
          surveyStatus: normalizePlanningSurveyStatus(String(data.surveyStatus ?? 'Pending')),
          acStartDate: String(data.acStartDate ?? ''),
          acClosureDate: String(data.acClosureDate ?? ''),
          noOfDays: Number(data.noOfDays ?? 0),
          dailyRemarks: String(data.dailyRemarks ?? ''),
          teamType: String(data.teamType ?? ''),
          acType: String(data.acType ?? ''),
          questionnaireStatus: normalizeQuestionnaireStatus(
            String(data.questionnaireStatus ?? ''),
          ),
          questionnaireLink: getSafeQuestionnaireLink(String(data.questionnaireLink ?? '')),
          questionnaireQc: normalizeQuestionnaireQc(String(data.questionnaireQc ?? '')),
          updatedByUid: String(data.updatedByUid ?? ''),
        };
      })
      .sort((a, b) => a.acNo - b.acNo);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePlanningEntryInFirestore(
  entry: PlanningSheetEntry,
  uid: string,
  isNew: boolean,
): Promise<void> {
  const path = `planningEntries/${entry.id}`;
  const payload = sanitizePlanningEntryPayload({ ...entry, updatedByUid: uid });
  try {
    const ref = doc(db, 'planningEntries', entry.id);
    if (isNew) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        srNo: payload.srNo,
        zone: payload.zone,
        district: payload.district,
        pcNo: payload.pcNo,
        pcName: payload.pcName,
        acNo: payload.acNo,
        acName: payload.acName,
        priority: payload.priority,
        sequence: payload.sequence,
        teamCode: payload.teamCode,
        coordinator: payload.coordinator,
        teamStrength: payload.teamStrength,
        surveyStatus: payload.surveyStatus,
        acStartDate: payload.acStartDate,
        acClosureDate: payload.acClosureDate,
        noOfDays: payload.noOfDays,
        dailyRemarks: payload.dailyRemarks,
        teamType: payload.teamType,
        acType: payload.acType,
        questionnaireStatus: payload.questionnaireStatus,
        questionnaireLink: payload.questionnaireLink,
        questionnaireQc: payload.questionnaireQc,
        updatedByUid: payload.updatedByUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePlanningEntryInFirestore(entryId: string): Promise<void> {
  const path = `planningEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'planningEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importPlanningEntriesBatchToFirestore(
  entries: PlanningSheetEntry[],
  uid: string,
): Promise<number> {
  const path = 'planningEntries';
  try {
    let imported = 0;
    const chunkSize = 400;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const chunk = entries.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const sanitized = sanitizePlanningEntryPayload({ ...entry, updatedByUid: uid });
        const ref = doc(db, 'planningEntries', entry.id);
        batch.set(ref, {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        imported++;
      }
      await batch.commit();
    }
    return imported;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchScopedSheetTabs(
  role: UserRole,
  assignedState: string = ALL_STATES_SCOPE,
  canAccessCapiSheet: boolean = false,
): Promise<CustomSheetTab[]> {
  const path = 'sheetTabs';
  try {
    const normalizedState = normalizeIndianState(assignedState, DEFAULT_STATE);
    const national = hasNationalAccess(role, assignedState);
    const results: CustomSheetTab[] = [];

    const mapDoc = (d: { id: string; data: () => Record<string, unknown> }): CustomSheetTab => {
      const data = d.data();
      const workbook: SheetWorkbookType = data.workbook === 'planning' ? 'planning' : 'capi';
      const headers = Array.isArray(data.headers) ? data.headers.map((h) => String(h ?? '')) : [];
      const rows = Array.isArray(data.rows)
        ? data.rows.map((r) => {
            const rec = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
            const clean: Record<string, string> = {};
            for (const h of headers) {
              clean[h] = String(rec[h] ?? '');
            }
            return clean;
          })
        : [];
      return {
        id: d.id,
        workbook,
        state: normalizeIndianState(String(data.state ?? ''), DEFAULT_STATE),
        tabName: String(data.tabName ?? 'Extra Tab'),
        headers,
        rows,
        sourceFileName: String(data.sourceFileName ?? ''),
        updatedByUid: String(data.updatedByUid ?? ''),
      };
    };

    // Always query planning tabs (viewable by everyone in state)
    const planningQ = national
      ? query(collection(db, 'sheetTabs'), where('workbook', '==', 'planning'), limit(100))
      : query(
          collection(db, 'sheetTabs'),
          where('workbook', '==', 'planning'),
          where('state', '==', normalizedState),
          limit(50),
        );
    const planningSnap = await getDocs(planningQ);
    for (const d of planningSnap.docs) {
      results.push(mapDoc(d));
    }

    // Only query capi tabs if authorized for CAPI Input Sheet
    if (role === 'super_admin' || canAccessCapiSheet) {
      const capiQ = national
        ? query(collection(db, 'sheetTabs'), where('workbook', '==', 'capi'), limit(100))
        : query(
            collection(db, 'sheetTabs'),
            where('workbook', '==', 'capi'),
            where('state', '==', normalizedState),
            limit(50),
          );
      const capiSnap = await getDocs(capiQ);
      for (const d of capiSnap.docs) {
        results.push(mapDoc(d));
      }
    }

    return results.sort((a, b) => a.tabName.localeCompare(b.tabName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSheetTabInFirestore(
  tab: CustomSheetTab,
  uid: string,
): Promise<void> {
  const path = `sheetTabs/${tab.id}`;
  const payload = sanitizeCustomSheetTabPayload({ ...tab, updatedByUid: uid });
  try {
    const ref = doc(db, 'sheetTabs', tab.id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        tabName: payload.tabName,
        headers: payload.headers,
        rows: payload.rows,
        sourceFileName: payload.sourceFileName,
        updatedByUid: payload.updatedByUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSheetTabInFirestore(tabId: string): Promise<void> {
  const path = `sheetTabs/${tabId}`;
  try {
    await deleteDoc(doc(db, 'sheetTabs', tabId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

