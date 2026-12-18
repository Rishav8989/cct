# Security Specification: CCT India Workforce Ledger

## 1. Data Invariants
1. **Authenticated & Verified Only**: Every Firestore read/write requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **3-Tier Role Hierarchy (`super_admin` > `state_head` > `coordinator`)**:
   - **Super User (`super_admin`)**: Bootstrapped for `rishavpapaji@gmail.com` and `rishav@kamakhyaanalytics.com` (and any active `super_admin` role assignment). Has unconditional All-India (`ALL`) access across all 36 States & UTs, and holds **exclusive authority** to create, edit, suspend, delete, or toggle CAPI / Planning sheet permissions on `state_head` and `super_admin` accounts.
   - **State Head (`state_head`)**: Scoped to their assigned `state` (or `ALL` if National State Head). Can manage agents, expenses, morning updates, and `coordinator` role assignments within their assigned state — **CANNOT create, modify, toggle permissions on, suspend, or delete any `state_head` or `super_admin` assignment**.
   - **Coordinator (`coordinator`)**: Scoped strictly to their exact `state` and `coordinatorName` team.
3. **Coordinator Scope Isolation**: A Coordinator can ONLY `get` and `list` records where both `resource.data.state == currentUserState()` AND `resource.data.coordinatorName == currentCoordinatorName()`. A Coordinator can ONLY `update` `agents` in their state and team on `['attendance', 'additionalRemark', 'updatedAt', 'updatedByUid']`.
4. **No Self-Privilege Escalation**: Users cannot create or update their own `/users/{userId}` document with elevated role, state scope, or sheet grants unless backed by an active verified `roleAssignments` record. Suspended assignments (`active == false`) immediately revoke access.
5. **PII Isolation**: `/users/{userId}` and `/roleAssignments/{assignmentId}` are strictly restricted to owner, same-state State Head, National Head, or Super User.
6. **Strict Schema & Bounds**: All IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), `state` is required (`2..80` chars, never `'ALL'` on operational records), `createdAt` is immutable (`== request.time` on create), and `updatedAt == request.time`.
7. **CAPI Input Sheet Restricted Access (Including State Head Revocation)**: `/capiInputEntries/{entryId}` is accessible (`get`, `list`, `create`, `update`, `delete`) ONLY to Super Users, active same-state State Heads whose `canAccessCapiSheet` has NOT been revoked (`!= false`), or active same-state Coordinators whose `/roleAssignments/{emailId}` explicitly sets `canAccessCapiSheet == true`.
8. **Planning Sheet View vs. Selected-Editor Write Access (Including State Head Revocation)**: `/planningEntries/{entryId}` is viewable (`get`, `list`) by Super Users, same-state State Heads, and active same-state Coordinators, while `create`, `update`, and `delete` are strictly restricted to Super Users, active same-state State Heads whose `canEditPlanningSheet` has NOT been revoked (`!= false`), or active same-state Coordinators whose `/roleAssignments/{emailId}` explicitly sets `canEditPlanningSheet == true`.
9. **Multi-Tab Workbook Extra Tabs (`/sheetTabs/{tabId}`)**: Extra tabs attached to `workbook == 'capi'` inherit `canAccessCapiFor(state)` for both read and write. Extra tabs attached to `workbook == 'planning'` inherit `canViewPlanningFor(state)` for read and `canEditPlanningFor(state)` for write. Strict bounds (`headers <= 40`, `rows <= 500`, `tabName <= 80`) are enforced.

## 2. Dirty Dozen Adversarial Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated List**: `list(/agents)`, `list(/capiInputEntries)`, `list(/planningEntries)`, or `list(/sheetTabs)` with `auth == null` -> DENIED.
2. **Unverified Email Spoof**: `get(/agents/KAF-740)` with `email: 'rishavpapaji@gmail.com'` and `email_verified: false` -> DENIED.
3. **Cross-State State Head Read**: Uttar Pradesh State Head attempts `get(/agents/KAF-740)` or `get(/planningEntries/plan_uttarakhand_ac1)` (`state: 'Uttarakhand'`) -> DENIED.
4. **Revoked State Head CAPI/Planning Write**: Uttarakhand State Head whose `roleAssignments` doc has `canAccessCapiSheet: false` or `canEditPlanningSheet: false` attempts CAPI read/write or Planning write -> DENIED.
5. **State Head Attempts to Modify State Head or Super User Assignment**: State Head attempts `create`, `update`, or `delete` on `/roleAssignments/{id}` where `role` is `'state_head'` or `'super_admin'` -> DENIED.
6. **Unauthorized Coordinator CAPI Read/Write**: Coordinator (`Manish Awasthi`, `Uttarakhand`, `canAccessCapiSheet: false`) attempts `get`, `list`, `create`, `update`, or `delete` on `/capiInputEntries/*` or `/sheetTabs/*` (`workbook: 'capi'`) -> DENIED.
7. **View-Only Coordinator Planning Sheet Write**: Coordinator (`Manish Awasthi`, `Uttarakhand`, `canEditPlanningSheet: false`) attempts `create`, `update`, or `delete` on `/planningEntries/*` or `/sheetTabs/*` (`workbook: 'planning'`) -> DENIED.
8. **Coordinator Self-Grants Sheet Access**: Coordinator creates or updates `/users/{uid}` with `canAccessCapiSheet: true` or `canEditPlanningSheet: true` when their `roleAssignments` doc has `false` -> DENIED.
9. **State Head Escalates Role to Super User or ALL**: State Head (`Uttar Pradesh`) creates `roleAssignments` with `state: 'ALL'` or `role: 'super_admin'` -> DENIED.
10. **Shadow Ghost Field Injection**: Authorized user creates `/sheetTabs/tab_1` or `/planningEntries/plan_uk_1` with extra field `internalFlag: true` -> DENIED (`keys().hasOnly(...)`).
11. **Unsafe Questionnaire Link or Out-of-Bounds Metrics**: Authorized user writes `/planningEntries/plan_uk_1` with `questionnaireLink: 'javascript:alert(1)'` or `acNo: 0` -> DENIED.
12. **Client Timestamp Forgery**: Authorized user creates `/sheetTabs/tab_1` with backdated `createdAt` (`!= request.time`) -> DENIED.

