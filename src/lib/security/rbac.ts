/**
 * Role-Based Access Control (RBAC) & Authorization Matrix
 *
 * Implements:
 * 1. User roles: GUEST, CREATOR, PRO, ADMIN
 * 2. Fine-grained permissions & role-to-permission mapping
 * 3. Role hierarchy and level checking
 * 4. IDOR Defense (verifyProjectOwnership)
 * 5. Identity header and session cookie constants
 */

export type UserRole = "GUEST" | "CREATOR" | "PRO" | "ADMIN";

export type Permission =
  | "public:read"
  | "project:create"
  | "project:read_own"
  | "project:update_own"
  | "project:delete_own"
  | "project:read_all"
  | "project:update_all"
  | "project:delete_all"
  | "credits:read_own"
  | "credits:topup"
  | "credits:deduct"
  | "render:trigger"
  | "render:read_status"
  | "admin:access"
  | "admin:manage_users"
  | "admin:manage_credits";

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  GUEST: 0,
  CREATOR: 1,
  PRO: 2,
  ADMIN: 3,
} as const;

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  GUEST: [
    "public:read",
    "render:read_status",
  ],
  CREATOR: [
    "public:read",
    "project:create",
    "project:read_own",
    "project:update_own",
    "project:delete_own",
    "credits:read_own",
    "credits:topup",
    "credits:deduct",
    "render:trigger",
    "render:read_status",
  ],
  PRO: [
    "public:read",
    "project:create",
    "project:read_own",
    "project:update_own",
    "project:delete_own",
    "credits:read_own",
    "credits:topup",
    "credits:deduct",
    "render:trigger",
    "render:read_status",
  ],
  ADMIN: [
    "public:read",
    "project:create",
    "project:read_own",
    "project:update_own",
    "project:delete_own",
    "project:read_all",
    "project:update_all",
    "project:delete_all",
    "credits:read_own",
    "credits:topup",
    "credits:deduct",
    "render:trigger",
    "render:read_status",
    "admin:access",
    "admin:manage_users",
    "admin:manage_credits",
  ],
} as const;

export interface AuthUser {
  id: string;
  email?: string;
  name?: string;
  role: UserRole;
  status?: "PENDENTE" | "ATIVO" | "BLOQUEADO";
  isAnonymous?: boolean;
}

export const AUTH_HEADERS = {
  USER_ID: "x-user-id",
  USER_ROLE: "x-user-role",
  USER_EMAIL: "x-user-email",
  USER_STATUS: "x-user-status",
} as const;

export const SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
] as const;

/**
 * Checks if a given role possesses a specific permission
 */
export function hasPermission(
  role: UserRole | undefined | null,
  permission: Permission
): boolean {
  if (!role) return false;
  const permissions = ROLE_PERMISSIONS[role];
  return permissions ? permissions.includes(permission) : false;
}

/**
 * Checks whether userRole meets or exceeds the required minRole in the hierarchy
 */
export function hasMinimumRole(
  userRole: UserRole | undefined | null,
  minRole: UserRole
): boolean {
  if (!userRole) return false;
  const userLevel = ROLE_HIERARCHY[userRole] ?? 0;
  const minLevel = ROLE_HIERARCHY[minRole] ?? 0;
  return userLevel >= minLevel;
}

/**
 * Evaluates whether a user identity corresponds to an unauthenticated or guest session
 */
export function isGuest(user: AuthUser | null | undefined): boolean {
  if (!user) return true;
  return user.role === "GUEST" || !!user.isAnonymous;
}

/**
 * IDOR Defense: Verifies if a user has ownership or administrative permissions
 * over a given resource.
 */
export function verifyProjectOwnership(
  projectOwnerId: string | null | undefined,
  requesterId: string | null | undefined,
  requesterRole?: string | null,
  action: "READ" | "WRITE" | "DELETE" = "READ"
): boolean {
  // 1. ADMINs have global access
  if (requesterRole === "ADMIN") {
    return true;
  }

  // 2. If project has no owner (legacy or unassigned demo template):
  // Allow READ access to anyone (including GUEST), but block WRITE/DELETE for non-admins
  if (!projectOwnerId) {
    return action === "READ";
  }

  // 3. If requester ID is missing or requester is GUEST, deny access to owned project
  if (!requesterId || requesterRole === "GUEST") {
    return false;
  }

  // 4. Strict tenant match
  return projectOwnerId === requesterId;
}
