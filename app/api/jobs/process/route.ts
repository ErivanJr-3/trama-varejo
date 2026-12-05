import { createAdmin } from "@/lib/supabase/admin";
import { secureEquals } from "@/lib/integrations/secrets";
import { processIntegrationJobs } from "@/lib/integrations/jobs";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !secureEquals(request.headers.get("authorization"), "Bearer " + secret)) {
    return new Response(null, { status: 401 });
  }
  try {
    const processed = await processIntegrationJobs(createAdmin());
    return Response.json({ processed }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "integration_jobs_unavailable" }, { status: 503 });
  }
}
