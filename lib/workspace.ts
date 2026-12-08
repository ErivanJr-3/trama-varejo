import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authConfigured, authRequestHeaders, getAuth } from "@/lib/auth";
import { createDataClient } from "@/lib/db/client";
import { getDatabasePool } from "@/lib/db/pool";

export const workspaceCookie = "trama_organizacao";

const roleNames = {
  owner: "Proprietário",
  manager: "Gerente",
  finance: "Financeiro",
  seller: "Vendedor",
  stock: "Estoquista",
};

export const roles = Object.keys(roleNames) as Role[];
export const roleLabels = roleNames;
export type Role = keyof typeof roleNames;
export type Permission =
  | "commercial"
  | "products"
  | "stock"
  | "finance"
  | "automation"
  | "reports"
  | "settings"
  | "team"
  | "customers:manage"
  | "products:manage"
  | "stock:manage"
  | "sales:manage"
  | "finance:manage"
  | "integrations:manage";

const rolePermissions: Record<Exclude<Role, "owner">, readonly Permission[]> = {
  manager: ["commercial", "products", "stock", "finance", "reports", "settings", "customers:manage", "products:manage", "stock:manage", "sales:manage"],
  finance: ["commercial", "finance", "automation", "reports", "settings", "finance:manage"],
  seller: ["commercial", "products", "settings", "customers:manage", "sales:manage"],
  stock: ["products", "stock", "settings", "products:manage", "stock:manage"],
};

export function can(role: Role, permission: Permission) {
  return role === "owner" || rolePermissions[role].includes(permission);
}

export function isRole(value: string): value is Role {
  return Object.hasOwn(roleNames, value);
}

export type Organization = {
  id: string;
  name: string;
  slug: string;
  status: string;
  accentColor?: string;
};

type Membership = {
  role: Role;
  status: string;
  organization: Organization;
};

type RawMembership = Omit<Membership, "organization" | "role"> & {
  role: string;
  organization: Organization | Organization[] | null;
};

export const getIdentity = cache(async () => {
  if (!authConfigured()) return null;
  const identity = await getAuth().api.getSession({ headers: await authRequestHeaders() });
  if (!identity?.user.emailVerified) return null;
  const { user, session } = identity;
  let verifiedMfa = false;
  if (user.twoFactorEnabled) {
    const { rowCount } = await getDatabasePool().query(
      `select 1 from public.identity_sessions
       where id = $1 and user_id = $2 and expires_at > now() and mfa_verified_at is not null`,
      [session.id, user.id],
    );
    verifiedMfa = rowCount === 1;
  }
  const db = createDataClient({
    userId: user.id,
    sessionId: session.id,
    assurance: verifiedMfa ? "aal2" : "aal1",
  });
  return {
    db, user, session,
    needsMfa: Boolean(user.twoFactorEnabled && !verifiedMfa),
  };
});

export const requireIdentity = cache(async () => {
  const identity = await getIdentity();
  if (!identity) redirect("/entrar");
  if (identity.needsMfa) redirect("/verificar");
  return identity;
});

export const getMemberships = cache(async () => {
  const { db, user } = await requireIdentity();
  const { data, error } = await db
    .from("organization_members")
    .select("role,status,organization:organizations!inner(id,name,slug,status)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (error) throw new Error("Não foi possível carregar as organizações desta conta.");

  return ((data ?? []) as RawMembership[]).flatMap(({ organization, role, status }) => {
    const record = Array.isArray(organization) ? organization[0] : organization;
    return record && isRole(role) ? [{ organization: record, role, status }] : [];
  });
});

export const getWorkspace = cache(async () => {
  if (!authConfigured()) redirect("/entrar?aviso=configuracao");
  const { db, user } = await requireIdentity();
  const memberships = await getMemberships();
  const available = memberships.filter(({ organization, status }) => status === "active" && organization.status === "active");
  if (!available.length) redirect(memberships.length ? "/acesso" : "/onboarding");

  const cookie = (await cookies()).get(workspaceCookie)?.value;
  const current = available.find(({ organization }) => organization.id === cookie) ?? available[0];
  const { data: settings } = await db.from("organization_settings")
    .select("accent_color").eq("organization_id", current.organization.id).maybeSingle();
  const color = settings?.accent_color;
  const organization = {
    ...current.organization,
    accentColor: typeof color === "string" && /^#[A-Fa-f0-9]{6}$/.test(color) ? color : undefined,
  };
  return { db, user, organization, role: current.role, memberships: available };
});

export async function requirePermission(permission: Permission) {
  const workspace = await getWorkspace();
  if (!can(workspace.role, permission)) redirect("/dashboard");
  return workspace;
}
