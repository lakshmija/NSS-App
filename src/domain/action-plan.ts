/**
 * Academic-year and action-plan domain types.
 *
 * This module is pure: no DOM, browser, Lit or database imports. Repositories
 * map persisted rows to these types and validate unknown data at the edge.
 */

export const ACTIVITY_TYPES = [
  'orientation',
  'community_service',
  'campus_activities',
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  orientation: 'Orientation',
  community_service: 'Community Service',
  campus_activities: 'Campus Activities',
};

export const DEFINITION_SOURCES = ['prescribed', 'custom'] as const;
export type DefinitionSource = (typeof DEFINITION_SOURCES)[number];

export type AcademicYearStatus = 'active' | 'archived';

export interface AcademicYear {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  status: AcademicYearStatus;
  /** Set when the year becomes read-only history. */
  archivedAt?: string;
  /** Reason recorded by the explicit archived-year correction flow. */
  correctionReason?: string;
  /** When the year was last reopened for correction. */
  correctedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademicYearInput {
  label: string;
  startDate: string;
  endDate: string;
  /** Optionally copy this year's plan into the new year. */
  copyFromYearId: string | null;
}

export interface TypeTargets {
  orientation: number;
  community_service: number;
  campus_activities: number;
}

export interface ActionPlan {
  id: string;
  academicYearId: string;
  copiedFromPlanId: string | null;
  typeTargets: TypeTargets;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityDefinition {
  id: string;
  actionPlanId: string;
  source: DefinitionSource;
  /** Stable user-supplied key for a prescribed definition; null for custom. */
  prescribedKey: string | null;
  activityType: ActivityType;
  name: string;
  description: string;
  /** Optional target/minimum for this plan line. Null means no target. */
  targetMinutes: number | null;
  sortOrder: number;
  /** Derived from `source`; prescribed definitions are locked, custom are not. */
  locked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomDefinitionInput {
  name: string;
  activityType: ActivityType;
  description: string;
  targetMinutes: number | null;
}

export function emptyTypeTargets(): TypeTargets {
  return {
    orientation: 0,
    community_service: 0,
    campus_activities: 0,
  };
}

/** Archived years are read-only history until the explicit reopen flow. */
export function isAcademicYearEditable(year: AcademicYear): boolean {
  return year.status === 'active';
}

export function isPrescribedDefinition(
  definition: ActivityDefinition,
): boolean {
  return definition.source === 'prescribed';
}

/** A definition's lock is derived from its source and must never drift. */
export function definitionLockedFor(
  source: DefinitionSource,
): boolean {
  return source === 'prescribed';
}

/** Definitions copied from a prior plan must get new identities. */
export function clonedDefinitionSource(
  definition: ActivityDefinition,
): Omit<
  ActivityDefinition,
  'id' | 'actionPlanId' | 'createdAt' | 'updatedAt'
> {
  return {
    source: definition.source,
    prescribedKey: definition.prescribedKey,
    activityType: definition.activityType,
    name: definition.name,
    description: definition.description,
    targetMinutes: definition.targetMinutes,
    sortOrder: definition.sortOrder,
    locked: definition.locked,
  };
}
