import {
  INDIA_MAP_VIEWBOX,
  INDIA_STATE_SHAPES,
  type IndiaStateShape,
} from './indiaMapData';
import type { UserRole } from './types';

export { INDIA_MAP_VIEWBOX, INDIA_STATE_SHAPES, type IndiaStateShape };

export const DEFAULT_STATE = 'Uttarakhand';
export const ALL_STATES_SCOPE = 'ALL';

export const ALL_INDIA_STATES: string[] = INDIA_STATE_SHAPES.map((s) => s.name);

const STATE_BY_LOWER = new Map<string, IndiaStateShape>();
const STATE_BY_CODE = new Map<string, IndiaStateShape>();

for (const shape of INDIA_STATE_SHAPES) {
  STATE_BY_LOWER.set(shape.name.toLowerCase(), shape);
  STATE_BY_CODE.set(shape.code.toLowerCase(), shape);
}

const STATE_ALIASES: Record<string, string> = {
  uttrakhand: 'Uttarakhand',
  uttaranchal: 'Uttarakhand',
  uk: 'Uttarakhand',
  up: 'Uttar Pradesh',
  mh: 'Maharashtra',
  hp: 'Himachal Pradesh',
  rj: 'Rajasthan',
  ka: 'Karnataka',
  dl: 'Delhi',
  'nct of delhi': 'Delhi',
  'new delhi': 'Delhi',
  'jammu & kashmir': 'Jammu and Kashmir',
  'j&k': 'Jammu and Kashmir',
  'andaman & nicobar islands': 'Andaman and Nicobar Islands',
  'andaman & nicobar': 'Andaman and Nicobar Islands',
  'dadra & nagar haveli and daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dnh & dd': 'Dadra and Nagar Haveli and Daman and Diu',
  dnhdd: 'Dadra and Nagar Haveli and Daman and Diu',
  orissa: 'Odisha',
  pondicherry: 'Puducherry',
  cg: 'Chhattisgarh',
  ts: 'Telangana',
  tg: 'Telangana',
};

export function isNationalScope(assignedState?: string): boolean {
  return (assignedState ?? '').trim().toUpperCase() === ALL_STATES_SCOPE;
}

export function matchKnownIndianState(raw?: string): string | null {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  const direct = STATE_BY_LOWER.get(lower);
  if (direct) return direct.name;
  const byCode = STATE_BY_CODE.get(lower);
  if (byCode) return byCode.name;
  const alias = STATE_ALIASES[lower];
  if (alias) return alias;
  return null;
}

export function normalizeIndianState(
  raw?: string,
  fallback: string = DEFAULT_STATE,
): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return fallback;
  if (cleaned.toUpperCase() === ALL_STATES_SCOPE) return ALL_STATES_SCOPE;
  return matchKnownIndianState(cleaned) ?? fallback;
}

export function isValidIndianStateOrAll(raw?: string): boolean {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return false;
  if (cleaned.toUpperCase() === ALL_STATES_SCOPE) return true;
  return STATE_BY_LOWER.has(cleaned.toLowerCase());
}

export function getStateShape(stateName: string): IndiaStateShape | undefined {
  return STATE_BY_LOWER.get(stateName.trim().toLowerCase());
}

export function isSuperUser(role: UserRole): boolean {
  return role === 'super_admin';
}

export function isStateLeadership(role: UserRole): boolean {
  return role === 'super_admin' || role === 'state_head';
}

export function hasNationalAccess(role: UserRole, assignedState?: string): boolean {
  if (role === 'super_admin') return true;
  return role === 'state_head' && isNationalScope(assignedState);
}

export function getRoleDisplayLabel(role: UserRole, assignedState?: string): string {
  if (role === 'super_admin') return 'Super User';
  if (role === 'state_head') {
    return isNationalScope(assignedState) ? 'National State Head' : 'State Head';
  }
  return 'Coordinator';
}

export function canAccessState(
  role: UserRole,
  assignedState: string,
  targetState: string,
): boolean {
  if (hasNationalAccess(role, assignedState)) {
    return true;
  }
  const normalizedAssigned = matchKnownIndianState(assignedState);
  const normalizedTarget = matchKnownIndianState(targetState);
  if (!normalizedAssigned || !normalizedTarget) return false;
  return normalizedAssigned === normalizedTarget;
}
