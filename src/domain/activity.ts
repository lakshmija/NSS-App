/**
 * Activity, subactivity and session domain types.
 *
 * This module is pure: no DOM, browser, Lit or database imports. Repositories
 * map persisted rows to these types and validate unknown data at the edge.
 *
 * The activity hierarchy is exactly two levels deep. A main activity
 * (`parentActivityId === null`) may carry subactivities; a subactivity may not
 * carry children of its own. Both parent and child sessions contribute to
 * activity-type hours by design (see ADR-006); the calculation never deduplicates
 * them.
 */
import type { DefinitionSource, ActivityType } from './action-plan';
import type { FundingCategory } from './finance';

export const ACTIVITY_STATUSES = ['active', 'archived'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

/** Exactly two hierarchy levels are allowed; a subactivity cannot have children. */
export const MAX_ACTIVITY_LEVELS = 2;

export interface Activity {
  id: string;
  actionPlanId: string;
  /** Null for a main activity; set for a subactivity pointing at its parent. */
  parentActivityId: string | null;
  /** Nullable plan line this recorded activity implements. */
  definitionId: string | null;
  source: DefinitionSource;
  /** Stable user-supplied key for a prescribed definition; null for custom. */
  prescribedKey: string | null;
  activityType: ActivityType;
  name: string;
  description: string;
  status: ActivityStatus;
  /** Optional target/minimum inherited from the linked plan line. */
  targetMinutes: number | null;
  /**
   * Funding classification for a main event. Subactivities always inherit it
   * and store null so a child can never disagree with an assigned parent.
   */
  fundingCategory: FundingCategory | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ActivitySession {
  id: string;
  activityId: string;
  /** Date-only value; never a timezone-shifted instant. */
  date: string;
  /** Whole minutes; never accumulated as floating-point hours. */
  minutes: number;
  /**
   * What happened in this session. Sessions are the working record on the
   * Activities screen, so a short description is stored beside the date.
   */
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityInput {
  actionPlanId: string;
  parentActivityId: string | null;
  definitionId: string | null;
  source: DefinitionSource;
  prescribedKey: string | null;
  activityType: ActivityType;
  name: string;
  description: string;
  targetMinutes: number | null;
  /** Optional sibling position; repositories assign the next free position. */
  sortOrder?: number;
}

/** A main activity has no parent; a subactivity always references its parent. */
export function isSubactivity(activity: Activity): boolean {
  return activity.parentActivityId !== null;
}

/** Only main activities can carry subactivities at this point in the design. */
export function canHaveSubactivities(activity: Activity): boolean {
  return activity.parentActivityId === null;
}

export function activityDurationMinutes(
  activity: Activity,
  sessions: readonly ActivitySession[],
): number {
  return sessions
    .filter((session) => session.activityId === activity.id)
    .reduce((sum, session) => sum + session.minutes, 0);
}
