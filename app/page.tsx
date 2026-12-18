import fs from 'node:fs';
import path from 'node:path';
import { WorkspaceShell } from '@/components/WorkspaceShell';
import { parseCapiInputSheetCsv, parseCapiMasterDictionaryCsv } from '@/lib/capiLogic';
import { buildMultiStateStarterAgents, parseCctSheetCsv } from '@/lib/cctLogic';
import { parsePlanningSheetCsv } from '@/lib/planningLogic';

export default function HomePage() {
  const csvPath = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'CCT_Uttarakhand_ae909368',
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf8');
  const uttarakhandAgents = parseCctSheetCsv(rawCsv);
  const initialSeedAgents = buildMultiStateStarterAgents(uttarakhandAgents);

  const capiCsvPath = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'Copy_of_KAF_UT_AE_2027_R1_R2_R3_CAPI_Inputsheet_V1_dec6b791',
  );
  const rawCapiCsv = fs.readFileSync(capiCsvPath, 'utf8');
  const initialSeedCapiEntries = parseCapiInputSheetCsv(rawCapiCsv, 'Uttarakhand');
  const initialSeedCapiMaster = parseCapiMasterDictionaryCsv(rawCapiCsv);

  const planningCsvPath = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'Copy_of_KAF_UT_AE_2027_R3_Planning_Sheet_Baseline_CAPI_Survey_f352ccdc',
  );
  const rawPlanningCsv = fs.readFileSync(planningCsvPath, 'utf8');
  const initialSeedPlanningEntries = parsePlanningSheetCsv(rawPlanningCsv, 'Uttarakhand');

  return (
    <WorkspaceShell
      initialSeedAgents={initialSeedAgents}
      initialSeedCapiEntries={initialSeedCapiEntries}
      initialSeedCapiMaster={initialSeedCapiMaster}
      initialSeedPlanningEntries={initialSeedPlanningEntries}
    />
  );
}
