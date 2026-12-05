import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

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
  if (!getSupabaseConfig()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email_confirmed_at || data.user.is_anonymous) return null;

  const enrolled = data.user.factors?.some(({ status }) => status === "verified");
  if (!enrolled) return { supabase, user: data.user, needsMfa: false };

  const access = await supabase.auth.getClaims();
  if (access.error || !access.data) throw new Error("Não foi possível verificar o nível de segurança da sessão.");
  return {
    supabase,
    user: data.user,
    needsMfa: access.data.claims.aal !== "aal2",
  };
});

export const requireIdentity = cache(async () => {
  const identity = await getIdentity();
  if (!identity) redirect("/entrar");
  if (identity.needsMfa) redirect("/verificar");
  return identity;
});

export const getMemberships = cache(async () => {
  const { supabase, user } = await requireIdentity();
  const { data, error } = await supabase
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
  if (!getSupabaseConfig()) redirect("/entrar?aviso=configuracao");
  const { supabase, user } = await requireIdentity();
  const memberships = await getMemberships();
  const available = memberships.filter(({ organization, status }) => status === "active" && organization.status === "active");
  if (!available.length) redirect(memberships.length ? "/acesso" : "/onboarding");

  const cookie = (await cookies()).get(workspaceCookie)?.value;
  const current = available.find(({ organization }) => organization.id === cookie) ?? available[0];
  const { data: settings } = await supabase.from("organization_settings")
    .select("accent_color").eq("organization_id", current.organization.id).maybeSingle();
  const color = settings?.accent_color;
  const organization = {
    ...current.organization,
    accentColor: typeof color === "string" && /^#[A-Fa-f0-9]{6}$/.test(color) ? color : undefined,
  };
  return { supabase, user, organization, role: current.role, memberships: available };
});

export async function requirePermission(permission: Permission) {
  const workspace = await getWorkspace();
  if (!can(workspace.role, permission)) redirect("/dashboard");
  return workspace;
}
