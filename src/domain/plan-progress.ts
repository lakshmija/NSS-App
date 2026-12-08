/**
 * Plan progress calculators. Activity hours, per-student hours and meeting
 * student hours are separate measures and are never combined here.
 *
 * Completed plan hours come from persisted activity sessions through
 * `buildActivityContributions` and from explicitly eligible linked meetings
 * through `buildMeetingContributions`. The meeting subtotal is kept separately
 * so a report can label it as a meeting contribution.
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
import type { Meeting } from './attendance';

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

export interface ProgressBreakdown {
  /** Session-only minutes; never includes meeting contributions. */
  sessionMinutes: number;
  /** Explicit linked-meeting minutes, labelled separately. */
  meetingMinutes: number;
}

export interface DefinitionProgress {
  definition: ActivityDefinition;
  progress: Progress;
  breakdown: ProgressBreakdown;
}

export interface PlanProgress {
  /** Total completed plan minutes by type (sessions + eligible meetings). */
  typeCompleted: TypeTargets;
  /** Session-only subtotal by type, kept separate for display. */
  typeSessionCompleted: TypeTargets;
  /** Linked-meeting subtotal by type, kept separate for display. */
  typeMeetingCompleted: TypeTargets;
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

function minutesBySource(
  contributions: readonly ActivityContribution[],
  source: 'session' | 'meeting',
): TypeTargets {
  return activityMinutesByType(
    contributions.filter((contribution) =>
      source === 'meeting'
        ? contribution.source === 'meeting'
        : contribution.source !== 'meeting',
    ),
  );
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

function definitionBreakdown(
  contributions: readonly ActivityContribution[],
): Record<string, ProgressBreakdown> {
  const totals: Record<string, ProgressBreakdown> = {};
  for (const contribution of contributions) {
    if (!contribution.definitionId) continue;
    const entry =
      totals[contribution.definitionId] ??
      (totals[contribution.definitionId] = {
        sessionMinutes: 0,
        meetingMinutes: 0,
      });
    if (contribution.source === 'meeting') {
      entry.meetingMinutes += wholeMinutes(contribution.minutes);
    } else {
      entry.sessionMinutes += wholeMinutes(contribution.minutes);
    }
  }
  return totals;
}

/**
 * Build the plan contributions from recorded activity sessions.
 *
 * Every session of an active activity contributes its minutes once. Parent and
 * child sessions are both included on purpose; the parent/child double counting
 * is a product rule (ADR-006), never a bug.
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
 * Build explicit linked-meeting contributions to plan hours.
 *
 * A meeting contributes only when it is linked to an active activity and has a
 * duration. Its minutes use the linked activity's type and definition so the
 * contribution appears beside activity sessions without being merged into them.
 */
export function buildMeetingContributions(
  meetings: readonly Meeting[],
  activities: readonly Activity[],
): ActivityContribution[] {
  const contributions: ActivityContribution[] = [];
  for (const meeting of meetings) {
    if (!meeting.contributesToPlan) continue;
    if (meeting.durationMinutes === null) continue;
    if (meeting.linkedActivityId === null) continue;
    const activity = activities.find(
      (item) => item.id === meeting.linkedActivityId,
    );
    if (!activity || activity.status !== 'active') continue;
    contributions.push({
      activityType: activity.activityType,
      definitionId: activity.definitionId,
      minutes: meeting.durationMinutes,
      source: 'meeting',
    });
  }
  return contributions;
}

/** Session and meeting contributions together, in one persisted list. */
export function buildPlanContributions(
  activities: readonly Activity[],
  sessions: readonly ActivitySession[],
  meetings: readonly Meeting[] = [],
): ActivityContribution[] {
  return [
    ...buildActivityContributions(activities, sessions),
    ...buildMeetingContributions(meetings, activities),
  ];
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
  const typeSessionCompleted = minutesBySource(contributions, 'session');
  const typeMeetingCompleted = minutesBySource(contributions, 'meeting');
  const perDefinition = definitionMinutes(contributions);
  const perDefinitionBreakdown = definitionBreakdown(contributions);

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
      breakdown: perDefinitionBreakdown[definition.id] ?? {
        sessionMinutes: 0,
        meetingMinutes: 0,
      },
    }));

  return {
    typeCompleted,
    typeSessionCompleted,
    typeMeetingCompleted,
    typeProgress,
    definitionProgress,
  };
}
