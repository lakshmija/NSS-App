/**
 * Tiny hash router. Hash routing keeps deep links working on any static host
 * (including file-based previews) without server rewrites.
 */

export const ROUTES = [
  'dashboard',
  'action-plan',
  'activities',
  'students',
  'attendance',
  'finance',
  'reports',
  'more',
  'settings',
] as const;

export type RouteId = (typeof ROUTES)[number];
export const DEFAULT_ROUTE: RouteId = 'dashboard';

/** Routes that live behind the "More" destination on the bottom navigation. */
export const SECONDARY_ROUTES = [
  'action-plan',
  'students',
  'finance',
  'reports',
  'settings',
] as const satisfies readonly RouteId[];

export type SecondaryRoute = (typeof SECONDARY_ROUTES)[number];

export function isRouteId(value: unknown): value is RouteId {
  return (
    typeof value === 'string' && (ROUTES as readonly string[]).includes(value)
  );
}

export function isSecondaryRoute(route: RouteId): route is SecondaryRoute {
  return (SECONDARY_ROUTES as readonly string[]).includes(route);
}

export function parseRoute(hash: string): RouteId {
  const clean = hash.replace(/^#\/+/, '').split(/[/?]/)[0] ?? '';
  return isRouteId(clean) ? clean : DEFAULT_ROUTE;
}

export function routeToHash(route: RouteId): string {
  return `#/${route}`;
}
