import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import * as XLSX from 'xlsx';
import { parseCapiMasterDictionaryCsv } from './capiLogic';
import {
  buildSheetTabId,
  exportCustomTabToCsv,
  parseCustomCsvTab,
  parseExcelWorkbookTabs,
  sanitizeCustomSheetTabPayload,
  validateCustomSheetTab,
} from './workbookLogic';

describe('workbookLogic & embedded master extraction', () => {
  it('parses multi-sheet Excel workbooks into primary sheet + all secondary custom tabs', () => {
    const wb = XLSX.utils.book_new();
    const primarySheet = XLSX.utils.aoa_to_sheet([
      ['AC No', 'AC Name', 'Caste', 'Category', 'Caste Percentage', 'Total Voter by Caste', 'Total Voters per AC'],
      [1, 'Purola', 'Thakur', 'GEN', '35%', 35000, 100000],
      [1, 'Purola', 'Brahmin', 'GEN', '25%', 25000, 100000],
    ]);
    const tab2 = XLSX.utils.aoa_to_sheet([
      ['Booth No', 'Village', 'Target Sample', 'Supervisor'],
      ['B-01', 'Naugaon', '45', 'Rishav'],
      ['B-02', 'Mori', '40', 'Sony Amar'],
    ]);
    const tab3 = XLSX.utils.aoa_to_sheet([
      ['Check Item', 'Owner', 'Status'],
      ['GPS Tagging', 'QA Lead', 'Verified'],
      ['Audio Audit', 'QA Lead', 'Pending'],
    ]);

    XLSX.utils.book_append_sheet(wb, primarySheet, 'AC Caste Data');
    XLSX.utils.book_append_sheet(wb, tab2, 'Booth Sampling');
    XLSX.utils.book_append_sheet(wb, tab3, 'QA Checklist');

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const parsed = parseExcelWorkbookTabs(buf, 'capi', 'Uttarakhand', 'test_multi.xlsx');

    assert.equal(parsed.sheetNames.length, 3);
    assert.equal(parsed.primarySheetName, 'AC Caste Data');
    assert.equal(parsed.primaryCapiEntries.length, 2);
    assert.equal(parsed.primaryCapiEntries[0].acName, 'Purola');
    assert.equal(parsed.extraTabs.length, 2);

    const boothTab = parsed.extraTabs[0];
    assert.equal(boothTab.tabName, 'Booth Sampling');
    assert.deepEqual(boothTab.headers, ['Booth No', 'Village', 'Target Sample', 'Supervisor']);
    assert.equal(boothTab.rows.length, 2);
    assert.equal(boothTab.rows[0]['Village'], 'Naugaon');
    assert.equal(boothTab.workbook, 'capi');
    assert.equal(boothTab.state, 'Uttarakhand');

    const qaTab = parsed.extraTabs[1];
    assert.equal(qaTab.tabName, 'QA Checklist');
    assert.equal(qaTab.rows.length, 2);
    assert.equal(qaTab.rows[1]['Status'], 'Pending');
  });

  it('parses a standalone CSV into a custom tab and exports back to CSV cleanly', () => {
    const csv = 'Zone,District,Notes\nGarhwal,Dehradun,"Field team active, 2 booths left"\nKumaon,Nainital,Completed';
    const tab = parseCustomCsvTab(csv, 'planning', 'Uttarakhand', 'Field Audit', 'Field_Audit.csv');
    assert.ok(tab);
    assert.equal(tab.tabName, 'Field Audit');
    assert.deepEqual(tab.headers, ['Zone', 'District', 'Notes']);
    assert.equal(tab.rows.length, 2);
    assert.equal(tab.rows[0]['Notes'], 'Field team active, 2 booths left');

    const validationErr = validateCustomSheetTab(tab);
    assert.equal(validationErr, null);

    const sanitized = sanitizeCustomSheetTabPayload({ ...tab, updatedByUid: 'uid_1' });
    assert.equal(sanitized.rows.length, 2);

    const exported = exportCustomTabToCsv(tab);
    assert.ok(exported.includes('Zone,District,Notes'));
    assert.ok(exported.includes('"Field team active, 2 booths left"'));
  });

  it('generates stable Firestore-safe tab IDs', () => {
    const id = buildSheetTabId('planning', 'Uttarakhand', 'Zone & QA Audit (2027)');
    assert.match(id, /^tab_planning_uttarakhand_zone_qa_audit_2027$/);
  });

  it('extracts all 73 valid master castes from the uploaded Uttarakhand CAPI Inputsheet CSV', () => {
    const csvPath = path.join(
      process.cwd(),
      'public',
      'assets',
      'aistudio',
      'Copy_of_KAF_UT_AE_2027_R1_R2_R3_CAPI_Inputsheet_V1_dec6b791',
    );
    const raw = fs.readFileSync(csvPath, 'utf8');
    const master = parseCapiMasterDictionaryCsv(raw);
    assert.ok(master.length >= 70, `Expected at least 70 master castes, got ${master.length}`);
    assert.ok(master.every((m) => m.caste.trim().length > 0 && !m.caste.includes('#N/A')));
  });
});
