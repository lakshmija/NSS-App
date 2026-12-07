/**
 * Tiny hash router. Hash routing keeps deep links working on any static host
 * (including file-based previews) without server rewrites.
 */

export const ROUTES = ['home', 'tasks', 'settings'] as const;
export type RouteId = (typeof ROUTES)[number];
export const DEFAULT_ROUTE: RouteId = 'home';

export function isRouteId(value: unknown): value is RouteId {
  return typeof value === 'string' && (ROUTES as readonly string[]).includes(value);
}

export function parseRoute(hash: string): RouteId {
  const clean = hash.replace(/^#\/+/, '').split(/[/?]/)[0] ?? '';
  return isRouteId(clean) ? clean : DEFAULT_ROUTE;
}

export function routeToHash(route: RouteId): string {
  return `#/${route}`;
}
