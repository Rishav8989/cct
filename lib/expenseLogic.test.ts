import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildMultiStateStarterAgents, parseCctSheetCsv } from './cctLogic';
import { INDIA_STATE_SHAPES } from './indiaStates';
import {
  buildAllIndiaSeedAllowances,
  buildAllIndiaSeedReimbursements,
  computeExpenseTotals,
  filterExpenses,
  formatInr,
  getSafeProofHref,
  SEED_ALLOWANCES,
  SEED_REIMBURSEMENTS,
  scopeExpensesByRole,
  validateAllowanceInput,
  validateProofUrl,
  validateReimbursementInput,
} from './expenseLogic';
import { detectImageType, isValidProofFilename } from './proofStorage';

test('scopes reimbursements and allowances strictly by state and role', () => {
  const sonyReimb = scopeExpensesByRole(
    SEED_REIMBURSEMENTS,
    'coordinator',
    'Sony Amar',
    'Uttarakhand',
  );
  assert.equal(sonyReimb.length, 1);
  assert.equal(sonyReimb[0].coordinatorName, 'Sony Amar');

  // Coordinator cannot access claims even with matching name if state doesn't match
  const sonyWrongState = scopeExpensesByRole(
    SEED_REIMBURSEMENTS,
    'coordinator',
    'Sony Amar',
    'Maharashtra',
  );
  assert.equal(sonyWrongState.length, 0);

  // National Head ('ALL') sees everything
  const nationalReimb = scopeExpensesByRole(SEED_REIMBURSEMENTS, 'state_head', '', 'ALL');
  assert.equal(nationalReimb.length, SEED_REIMBURSEMENTS.length);

  // UP State Head ONLY sees Uttar Pradesh claims
  const upStateHeadReimb = scopeExpensesByRole(
    SEED_REIMBURSEMENTS,
    'state_head',
    '',
    'Uttar Pradesh',
  );
  assert.equal(upStateHeadReimb.length, 1);
  assert.equal(upStateHeadReimb[0].state, 'Uttar Pradesh');

  const sonyAllow = scopeExpensesByRole(
    SEED_ALLOWANCES,
    'coordinator',
    'Sony Amar',
    'Uttarakhand',
  );
  assert.equal(sonyAllow.length, 1);
  assert.equal(sonyAllow[0].coordinatorName, 'Sony Amar');

  const emptyCoord = scopeExpensesByRole(SEED_ALLOWANCES, 'coordinator', '', 'Uttarakhand');
  assert.equal(emptyCoord.length, 0);
});

test('computes reimbursement and allowance totals accurately', () => {
  const ukReimbursements = SEED_REIMBURSEMENTS.filter((r) => r.state === 'Uttarakhand');
  const totals = computeExpenseTotals(ukReimbursements);
  assert.equal(totals.totalCount, 4);
  assert.equal(totals.approvedCount, 2);
  assert.equal(totals.pendingCount, 2);
  assert.equal(totals.totalAmount, 1250 + 640 + 2100 + 499);
  assert.equal(totals.approvedAmount, 1250 + 2100);
  assert.equal(totals.pendingAmount, 640 + 499);
});

test('filters expenses by search, status, state, and coordinator', () => {
  const filtered = filterExpenses(
    SEED_REIMBURSEMENTS,
    'state_head',
    '',
    {
      search: 'Haldwani',
      status: 'Approved',
      coordinator: 'Rishav',
    },
    'ALL',
    'Uttarakhand',
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'reimb_rishav_1');
});

test('validates reimbursement and allowance form inputs', () => {
  const badReimb = validateReimbursementInput({
    coordinatorName: 'Sony Amar',
    expenseDate: '',
    amount: '-50',
    description: '',
  });
  assert.equal(badReimb.valid, false);
  assert.ok(badReimb.errors.expenseDate);
  assert.ok(badReimb.errors.amount);
  assert.ok(badReimb.errors.description);

  const goodReimb = validateReimbursementInput({
    coordinatorName: 'Sony Amar',
    expenseDate: '2026-12-14',
    amount: '850',
    description: 'Fuel for Dehradun route',
    proofUrl: 'https://example.com/ticket.jpg',
  });
  assert.equal(goodReimb.valid, true);

  const badProofReimb = validateReimbursementInput({
    coordinatorName: 'Sony Amar',
    expenseDate: '2026-12-14',
    amount: '850',
    description: 'Train ticket',
    proofUrl: 'javascript:alert(1)',
  });
  assert.equal(badProofReimb.valid, false);
  assert.ok(badProofReimb.errors.proofUrl);

  const badAllow = validateAllowanceInput({
    coordinatorName: 'Sony Amar',
    effectiveDate: '2026-12-14',
    amount: '0',
    notes: 'ok',
  });
  assert.equal(badAllow.valid, false);
  assert.ok(badAllow.errors.amount);

  const goodAllow = validateAllowanceInput({
    coordinatorName: 'Sony Amar',
    effectiveDate: '2026-12-14',
    amount: '300',
    notes: 'Daily field allowance',
  });
  assert.equal(goodAllow.valid, true);
});

test('validates proof URLs and rejects unsafe schemes', () => {
  assert.equal(validateProofUrl('').valid, true);
  assert.equal(validateProofUrl('https://cdn.example.com/ticket.png').valid, true);
  assert.equal(
    validateProofUrl('/api/proofs/123e4567-e89b-12d3-a456-426614174000.png').valid,
    true,
  );
  assert.equal(validateProofUrl('javascript:alert(1)').valid, false);
  assert.equal(validateProofUrl('data:text/html,<script>alert(1)</script>').valid, false);
  assert.equal(getSafeProofHref('javascript:alert(1)'), '');
  assert.equal(getSafeProofHref('https://example.com/bill.jpg'), 'https://example.com/bill.jpg');
});

test('detects valid raster image signatures and rejects non-images', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.deepEqual(detectImageType(pngHeader), { ext: 'png', mime: 'image/png' });

  const jpgHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(detectImageType(jpgHeader), { ext: 'jpg', mime: 'image/jpeg' });

  const svgBytes = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
  assert.equal(detectImageType(svgBytes), null);

  assert.equal(isValidProofFilename('123e4567-e89b-12d3-a456-426614174000.png'), true);
  assert.equal(isValidProofFilename('../secret.png'), false);
  assert.equal(isValidProofFilename('123e4567-e89b-12d3-a456-426614174000.svg'), false);
});

test('formats INR currency cleanly', () => {
  assert.match(formatInr(1250), /1,250/);
});

test('generates dummy reimbursements and allowances for every Indian State and UT', () => {
  const csvPath = path.join(process.cwd(), 'public', 'assets', 'aistudio', 'CCT_Uttarakhand_ae909368');
  const multi = buildMultiStateStarterAgents(parseCctSheetCsv(fs.readFileSync(csvPath, 'utf8')));
  const allReimb = buildAllIndiaSeedReimbursements(multi);
  const allAllow = buildAllIndiaSeedAllowances(multi);

  for (const shape of INDIA_STATE_SHAPES) {
    assert.ok(
      allReimb.some((r) => r.state === shape.name),
      `Missing seed reimbursement for ${shape.name}`,
    );
    assert.ok(
      allAllow.some((a) => a.state === shape.name),
      `Missing seed allowance for ${shape.name}`,
    );
  }
});
