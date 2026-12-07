import type { SettingsRepository } from '../../data/settings-repository';
import { unitProfileInputSchema } from '../../data/schemas';
import type { UnitProfile, UnitProfileInput } from '../../domain/settings';

export interface SaveSettingsSuccess {
  ok: true;
  profile: UnitProfile;
}

export interface SaveSettingsFailure {
  ok: false;
  message: string;
  fieldErrors: Record<string, string>;
}

export type SaveSettingsResult = SaveSettingsSuccess | SaveSettingsFailure;

function fieldErrorsFrom(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && errors[key] === undefined) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

/**
 * Validate the form boundary, then persist. A repository rejection becomes a
 * visible failure result; it is never converted into a success state.
 */
export async function saveSettingsProfile(
  repository: SettingsRepository,
  input: UnitProfileInput,
): Promise<SaveSettingsResult> {
  const parsed = unitProfileInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: 'Check the highlighted fields and try again.',
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
    };
  }

  try {
    const profile = await repository.save(parsed.data);
    return { ok: true, profile };
  } catch {
    return {
      ok: false,
      message:
        'Settings were not saved. IndexedDB may be unavailable or out of space, so nothing was changed.',
      fieldErrors: {},
    };
  }
}
