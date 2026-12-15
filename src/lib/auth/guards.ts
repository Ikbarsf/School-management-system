import type { AppRole, ProfileRecord } from "@/types/database";

export function isProfileActive(
  profile: Pick<ProfileRecord, "is_active"> | null | undefined
): boolean {
  return Boolean(profile && profile.is_active === true);
}

export function hasRequiredRole(
  profile: Pick<ProfileRecord, "role" | "is_active"> | null | undefined,
  allowedRoles: readonly AppRole[]
): boolean {
  if (!isProfileActive(profile) || !profile) {
    return false;
  }
  return allowedRoles.includes(profile.role);
}
