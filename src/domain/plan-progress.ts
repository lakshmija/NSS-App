/**
 * Plan progress calculators. Activity hours, per-student hours and meeting
 * student hours are separate measures and are never combined here.
 *
 * Completed hours come from persisted activity sessions through
 * `buildActivityContributions`; meeting contributions are labelled separately
 * and arrive with the meeting register in M5.
 */
import {
  ACTIVITY_TYPES,
  emptyTypeTargets,
  type ActionPlan,
  type ActivityDefinition,
  type ActivityType,
  type TypeTargets,
} from './action-plan';
import type { Activity, ActivitySession } from './activity';

export interface ActivityContribution {
  activityType: ActivityType;
  /** Optional plan-definition link; null/omitted means only the type total. */
  definitionId?: string | null;
  minutes: number;
  /** Explicit linked-meeting contribution, labelled separately in reports. */
  source?: 'session' | 'meeting';
}

export interface Progress {
  targetMinutes: number;
  completedMinutes: number;
  remainingMinutes: number;
  overTargetMinutes: number;
}

export interface DefinitionProgress {
  definition: ActivityDefinition;
  progress: Progress;
}

export interface PlanProgress {
  typeCompleted: TypeTargets;
  typeProgress: Record<ActivityType, Progress>;
  definitionProgress: DefinitionProgress[];
}

function wholeMinutes(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

export function progressFor(
  targetMinutes: number,
  completedMinutes: number,
): Progress {
  const target = wholeMinutes(targetMinutes);
  const completed = wholeMinutes(completedMinutes);
  return {
    targetMinutes: target,
    completedMinutes: completed,
    remainingMinutes: Math.max(0, target - completed),
    overTargetMinutes: Math.max(0, completed - target),
  };
}

/** Sum contributed minutes by activity type. Parent and child both count. */
export function activityMinutesByType(
  contributions: readonly ActivityContribution[],
): TypeTargets {
  const totals = emptyTypeTargets();
  for (const contribution of contributions) {
    totals[contribution.activityType] += wholeMinutes(contribution.minutes);
  }
  return totals;
}

/** Sum contributed minutes by linked plan definition. */
export function definitionMinutes(
  contributions: readonly ActivityContribution[],
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const contribution of contributions) {
    if (!contribution.definitionId) continue;
    totals[contribution.definitionId] =
      (totals[contribution.definitionId] ?? 0) +
      wholeMinutes(contribution.minutes);
  }
  return totals;
}

/**
 * Build the plan contributions from recorded activity sessions.
 *
 * Every session of an active activity contributes its minutes once. Parent and
 * child sessions are both included on purpose; the parent/child double counting
 * is a product rule (ADR-006), never a bug. Meeting contributions use the
 * separate `source: 'meeting'` flag and are added by the meeting register in M5.
 */
export function buildActivityContributions(
  activities: readonly Activity[],
  sessions: readonly ActivitySession[],
): ActivityContribution[] {
  const contributions: ActivityContribution[] = [];
  for (const session of sessions) {
    const activity = activities.find((item) => item.id === session.activityId);
    if (!activity || activity.status !== 'active') continue;
    contributions.push({
      activityType: activity.activityType,
      definitionId: activity.definitionId,
      minutes: session.minutes,
      source: 'session',
    });
  }
  return contributions;
}

/**
 * Build every plan total from the same persisted contribution list.
 * Completed hours are never clamped to the target.
 */
export function buildPlanProgress(
  plan: ActionPlan,
  definitions: readonly ActivityDefinition[],
  contributions: readonly ActivityContribution[] = [],
): PlanProgress {
  const typeCompleted = activityMinutesByType(contributions);
  const perDefinition = definitionMinutes(contributions);

  const typeProgress = Object.fromEntries(
    ACTIVITY_TYPES.map((type) => [
      type,
      progressFor(plan.typeTargets[type], typeCompleted[type]),
    ]),
  ) as Record<ActivityType, Progress>;

  const definitionProgress = definitions
    .filter((definition) => definition.targetMinutes !== null)
    .map((definition) => ({
      definition,
      progress: progressFor(
        definition.targetMinutes ?? 0,
        perDefinition[definition.id] ?? 0,
      ),
    }));

  return { typeCompleted, typeProgress, definitionProgress };
}
