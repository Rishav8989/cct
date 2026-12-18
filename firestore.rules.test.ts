import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rule & Dirty Dozen Invariant Verification Test
 * Mirrors security_spec.md invariants against firestore.rules & firebase-blueprint.json
 */
const rulesPath = path.join(process.cwd(), 'firestore.rules');
const blueprintPath = path.join(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules enforces global default deny and email_verified check', () => {
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesText, /request\.auth != null && request\.auth\.token\.email_verified == true/);
});

test('firestore.rules enforces strict collection coverage and state schemas for all blueprint paths', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/users/{userId}'));
  assert.ok(paths.includes('/roleAssignments/{assignmentId}'));
  assert.ok(paths.includes('/agents/{agentId}'));
  assert.ok(paths.includes('/reimbursements/{claimId}'));
  assert.ok(paths.includes('/allowances/{allowanceId}'));
  assert.ok(paths.includes('/morningUpdates/{updateId}'));
  assert.ok(paths.includes('/capiInputEntries/{entryId}'));
  assert.ok(paths.includes('/planningEntries/{entryId}'));
  assert.ok(paths.includes('/sheetTabs/{tabId}'));
  for (const entityName of [
    'UserProfile',
    'RoleAssignment',
    'AgentRecord',
    'ReimbursementRecord',
    'AllowanceRecord',
    'MorningUpdateRecord',
    'CapiInputEntry',
    'PlanningSheetEntry',
    'CustomSheetTab',
  ]) {
    assert.ok(blueprint.entities[entityName].required.includes('state'));
  }
  assert.ok(blueprint.entities.UserProfile.properties.role.enum.includes('super_admin'));
  assert.ok(blueprint.entities.RoleAssignment.properties.role.enum.includes('super_admin'));
  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /match \/roleAssignments\/\{assignmentId\}/);
  assert.match(rulesText, /match \/agents\/\{agentId\}/);
  assert.match(rulesText, /match \/reimbursements\/\{claimId\}/);
  assert.match(rulesText, /match \/allowances\/\{allowanceId\}/);
  assert.match(rulesText, /match \/morningUpdates\/\{updateId\}/);
  assert.match(rulesText, /match \/capiInputEntries\/\{entryId\}/);
  assert.match(rulesText, /match \/planningEntries\/\{entryId\}/);
  assert.match(rulesText, /match \/sheetTabs\/\{tabId\}/);
});

test('firestore.rules enforces 3-tier Super User hierarchy, State Head revocation, Coordinator isolation, and sheetTabs permissions', () => {
  assert.match(rulesText, /function isBootstrappedSuperUser\(\)/);
  assert.match(rulesText, /rishavpapaji@gmail\.com/);
  assert.match(rulesText, /rishav@kamakhyaanalytics\.com/);
  assert.match(rulesText, /function isSuperUser\(\)/);
  assert.match(rulesText, /function isStateHeadFor\(targetState\)/);
  assert.match(rulesText, /function isCoordinatorFor\(targetState, coordName\)/);
  assert.match(rulesText, /function hasCapiCoordinatorGrant\(\)/);
  assert.match(rulesText, /function canAccessCapiFor\(targetState\)/);
  assert.match(rulesText, /function hasPlanningEditGrant\(\)/);
  assert.match(rulesText, /function canViewPlanningFor\(targetState\)/);
  assert.match(rulesText, /function canEditPlanningFor\(targetState\)/);
  assert.match(rulesText, /function canReadSheetTab\(workbook, targetState\)/);
  assert.match(rulesText, /function canWriteSheetTab\(workbook, targetState\)/);
  assert.match(rulesText, /currentUserState\(\) == targetState/);
  // State Head cannot modify other State Heads or Super Users
  assert.match(rulesText, /existing\(\)\.role == 'coordinator'\s*&& incoming\(\)\.role == 'coordinator'/);
  // State Head sheet grants are revocable via roleAssignments
  assert.match(rulesText, /isStateHeadFor\(targetState\)\s*&& \(!hasRoleAssignment\(\) \|\| roleAssignmentCapiGrant\(\)\)/);
  assert.match(rulesText, /isStateHeadFor\(targetState\)\s*&& \(!hasRoleAssignment\(\) \|\| roleAssignmentPlanningGrant\(\)\)/);
  assert.match(rulesText, /isStateHeadFor\(existing\(\)\.state\)\s*\|\| isCoordinatorFor\(existing\(\)\.state, existing\(\)\.coordinatorName\)/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(\['attendance', 'additionalRemark', 'updatedByUid', 'updatedAt'\]\)/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(\['operationalRemarks', 'updatedByUid', 'updatedAt'\]\)/);
  assert.match(rulesText, /incoming\(\)\.coordinatorName == existing\(\)\.coordinatorName/);
  assert.match(rulesText, /incoming\(\)\.state == existing\(\)\.state/);
  assert.match(rulesText, /incoming\(\)\.status == 'Pending'\s*&& incoming\(\)\.reviewNote == ''/);
  assert.match(rulesText, /roleAssignmentDoc\(\)\.canAccessCapiSheet == true/);
  assert.match(rulesText, /roleAssignmentDoc\(\)\.canEditPlanningSheet == true/);
  assert.match(rulesText, /canReadSheetTab\(existing\(\)\.workbook, existing\(\)\.state\)/);
  assert.match(rulesText, /canWriteSheetTab\(incoming\(\)\.workbook, incoming\(\)\.state\)/);
});

test('firestore.rules prevents shadow fields, timestamp forgery, and self-privilege escalation', () => {
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.role == existing\(\)\.role/);
  assert.match(rulesText, /data\.attendance\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /function isValidProofUrl\(val\)/);
  assert.match(rulesText, /function isValidHttpUrl\(val\)/);
  assert.match(rulesText, /function isValidMorningUpdate\(data\)/);
  assert.match(rulesText, /function isValidCapiEntry\(data\)/);
  assert.match(rulesText, /function isValidPlanningEntry\(data\)/);
  assert.match(rulesText, /function isValidSheetTab\(data\)/);
  assert.match(rulesText, /incoming\(\)\.canAccessCapiSheet == roleAssignmentCapiGrant\(\)/);
  assert.match(rulesText, /incoming\(\)\.canEditPlanningSheet == roleAssignmentPlanningGrant\(\)/);
});
