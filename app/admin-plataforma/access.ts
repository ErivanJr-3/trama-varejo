import "server-only";

import { notFound } from "next/navigation";
import { requireIdentity } from "@/lib/workspace";

export async function requirePlatformAdministrator() {
  const { db } = await requireIdentity();
  const { data, error } = await db.rpc("has_platform_access");
  if (error || data !== true) notFound();
  return db;
}
