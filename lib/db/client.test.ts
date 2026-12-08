import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminDataClient, createDataClient } from "./client";

const { connect, query, release } = vi.hoisted(() => ({
  connect: vi.fn(),
  query: vi.fn(),
  release: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("./pool", () => ({ getDatabasePool: () => ({ connect }) }));

const identity = {
  userId: "0538ee57-5bde-4ed7-a649-8358a1f0bdc0",
  sessionId: "d1fb35bd-0e76-42c1-a4c7-239b4b727ca3",
  assurance: "aal2",
} as const;
const organization = "bfe17645-1b39-4c7b-8fdf-13104c64ba38";

beforeEach(() => {
  vi.resetAllMocks();
  query.mockResolvedValue({ rows: [] });
  connect.mockResolvedValue({ query, release });
});

describe("PostgreSQL data client", () => {
  it("uses transaction-local authorization and parameters for filter values", async () => {
    const search = "%D'Ávila, & filhos%";
    const db = createDataClient(identity);
    const reply = await db.from("customers")
      .select("id")
      .eq("organization_id", organization)
      .or("name.ilike." + JSON.stringify(search));

    expect(reply.error).toBeNull();
    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN",
      'SET LOCAL ROLE "authenticated"; SET LOCAL TIME ZONE \'UTC\'',
      "SELECT set_config('request.jwt.claims', $1, true)",
      expect.stringContaining('"source"."name" ILIKE $2'),
      "COMMIT",
    ]);
    expect(query.mock.calls[2][1]).toEqual([JSON.stringify({
      sub: identity.userId, session_id: identity.sessionId, aal: identity.assurance,
    })]);
    expect(query.mock.calls[3][1]).toEqual([organization, search, 1000]);
    expect(query.mock.calls[3][0]).not.toContain(search);
    expect(release).toHaveBeenCalledWith(false);
  });

  it("scopes embedded relations by tenant and shares one snapshot with the exact count", async () => {
    const sqlCalls: { statement: string; values: unknown[] }[] = [];
    query.mockImplementation(async (statement: string, params: unknown[] = []) => {
      sqlCalls.push({ statement, values: [...params] });
      return statement.startsWith("SELECT count(*)") ? { rows: [{ count: "7" }] } : { rows: [] };
    });

    const reply = await createDataClient(identity).from("receivables")
      .select("id,sales!inner(number)", { count: "exact" })
      .eq("organization_id", organization)
      .eq("sales.number", 33)
      .order("id")
      .range(20, 24);

    expect(reply).toEqual({ error: null, data: [], count: 7 });
    expect(sqlCalls[0].statement).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(sqlCalls[3].statement).toContain('INNER JOIN LATERAL');
    expect(sqlCalls[3].statement).toContain('"source"."organization_id" = "related0"."organization_id"');
    expect(sqlCalls[3].statement).toContain('"source"."sale_id" = "related0"."id"');
    expect(sqlCalls[3].statement).toContain('"related0"."number" = $1');
    expect(sqlCalls[3].values).toEqual([33, organization]);
    expect(sqlCalls[4].values).toEqual([33, organization, 5, 20]);
  });

  it("rolls back a mutation if its single-record response cannot be satisfied", async () => {
    const reply = await createDataClient(identity).from("customers")
      .update({ name: "Novo nome" })
      .eq("organization_id", organization)
      .select("id")
      .single();

    expect(reply.error?.code).toBe("DATA_CARDINALITY");
    expect(query).toHaveBeenCalledWith(expect.stringContaining('WITH record AS (UPDATE public."customers"'), [
      "Novo nome", organization,
    ]);
    expect(query.mock.calls.at(-1)?.[0]).toBe("ROLLBACK");
    expect(query).not.toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledWith(false);
  });

  it("keeps set-returning RPC rows and scalar values in their expected shapes", async () => {
    query.mockImplementation(async (statement: string) => {
      if (statement.includes('FROM public."claim_integration_jobs"')) {
        return { rows: [{ value: { id: "job-1" } }] };
      }
      if (statement.includes('to_jsonb(public."create_organization"')) {
        return { rows: [{ value: organization }] };
      }
      return { rows: [] };
    });

    const jobs = await createAdminDataClient().rpc("claim_integration_jobs", { p_limit: 4 });
    const created = await createDataClient(identity).rpc("create_organization", { p_name: "Minha loja" });

    expect(jobs.data).toEqual([{ id: "job-1" }]);
    expect(created.data).toBe(organization);
    expect(query).toHaveBeenCalledWith('SET LOCAL ROLE "service_role"; SET LOCAL TIME ZONE \'UTC\'');
    expect(query).toHaveBeenCalledWith("SELECT set_config('request.jwt.claims', $1, true)", ["{}"]);
  });
});
