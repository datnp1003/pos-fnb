import type { Session } from "next-auth";
import { auth } from "./auth";

/**
 * Server-side authorization for server actions and route handlers.
 *
 * Server actions are public HTTP endpoints: the middleware only guards page
 * navigation, so every action must check the caller itself. These helpers read
 * the NextAuth session on each call and evaluate the role's permissions/scopes
 * without any module-level state (safe under concurrent requests).
 *
 * Permission format (same as src/lib/permissions.ts and the seeded roles):
 *   "*"                                super admin
 *   "module.*" / "module:*"            every action on a module
 *   "module.action" / "module:action"  one action (e.g. "order.open")
 * Scopes: JSON array of module keys the role can open, or ["*"].
 */

export type AuthUser = Session["user"];

export class AuthorizationError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "AuthorizationError";
  }
}

function parseList(raw: string | undefined | null): string[] {
  try {
    const value = JSON.parse(raw || "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function splitPermission(p: string): [string, string] {
  const sep = p.includes(":") ? ":" : ".";
  const [mod, act = ""] = p.split(sep);
  return [mod, act];
}

function isSuperAdmin(permissions: string[]): boolean {
  return permissions.includes("*");
}

/** True when the role can open the module at all (scope or any permission on it). */
export function hasModuleAccess(user: Pick<AuthUser, "permissions" | "scopes">, moduleKey: string): boolean {
  const permissions = parseList(user.permissions);
  const scopes = parseList(user.scopes);
  if (isSuperAdmin(permissions) || scopes.includes("*")) return true;
  if (scopes.includes(moduleKey)) return true;
  return permissions.some(p => splitPermission(p)[0] === moduleKey);
}

/** True when the role can create/edit/delete in the module ("module.*", "module.write", ...). */
export function hasWriteAccess(user: Pick<AuthUser, "permissions" | "scopes">, moduleKey: string): boolean {
  const permissions = parseList(user.permissions);
  if (isSuperAdmin(permissions)) return true;
  const writeActions = new Set(["*", "write", "create", "edit", "delete"]);
  return permissions.some(p => {
    const [mod, act] = splitPermission(p);
    return mod === moduleKey && writeActions.has(act);
  });
}

/** Returns the signed-in user or throws. */
export async function requireUser(): Promise<AuthUser> {
  const session = await auth();
  if (!session?.user?.id) throw new AuthorizationError("Not authenticated");
  return session.user;
}

/** Requires access to at least one of the given modules. */
export async function requireModule(...modules: string[]): Promise<AuthUser> {
  const user = await requireUser();
  if (!modules.some(m => hasModuleAccess(user, m))) {
    throw new AuthorizationError(`Forbidden: requires access to ${modules.join(" or ")}`);
  }
  return user;
}

/** Requires write permission on at least one of the given modules. */
export async function requireWrite(...modules: string[]): Promise<AuthUser> {
  const user = await requireUser();
  if (!modules.some(m => hasWriteAccess(user, m))) {
    throw new AuthorizationError(`Forbidden: requires write permission on ${modules.join(" or ")}`);
  }
  return user;
}

/** HTTP status for an authorization failure, or null for any other error. */
export function authErrorStatus(error: unknown): 401 | 403 | null {
  if (!(error instanceof AuthorizationError)) return null;
  return error.message === "Not authenticated" ? 401 : 403;
}
