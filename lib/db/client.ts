import "server-only";

import type { PoolClient } from "pg";
import { getDatabasePool } from "./pool";

const tables = [
  "asaas_customers", "audit_logs", "automation_rules", "background_jobs", "bank_slips", "customers",
  "integration_credentials", "integration_settings", "inventory_movements", "inventory_positions",
  "organization_invitations", "organization_members", "organization_settings", "organizations", "payables",
  "product_variants", "products", "purchase_order_items", "purchase_orders", "receivables", "sale_items",
  "sales", "suppliers", "webhook_events", "whatsapp_messages",
] as const;
type Table = (typeof tables)[number];

const functions = {
  accept_organization_invitation: "scalar",
  add_product_variant: "scalar",
  adjust_inventory: "scalar",
  apply_boleto_snapshot: "void",
  assign_platform_plan: "void",
  cancel_automation_message: "void",
  cancel_sale: "void",
  cash_flow_month: "rows",
  change_platform_organization_status: "void",
  claim_integration_jobs: "rows",
  close_payable: "scalar",
  close_purchase_order: "scalar",
  create_organization: "scalar",
  create_organization_invitation: "scalar",
  create_product_with_variant: "scalar",
  create_purchase_order: "scalar",
  customer_portal_statement: "scalar",
  dashboard_overview: "scalar",
  end_customer_portal_session: "void",
  enqueue_boleto: "scalar",
  enqueue_boleto_reconciliation: "void",
  finance_totals: "rows",
  has_platform_access: "scalar",
  ingest_integration_event: "void",
  issue_customer_portal_link: "scalar",
  list_my_sessions: "rows",
  list_organization_members: "rows",
  organization_platform_subscription: "scalar",
  platform_overview: "scalar",
  receivables_aging: "scalar",
  record_sale: "scalar",
  redeem_customer_portal_link: "scalar",
  register_demo_request: "scalar",
  reserve_boleto_submission: "scalar",
  reserve_whatsapp_submission: "scalar",
  revoke_organization_invitation: "void",
  save_integration: "void",
  save_payable: "scalar",
  save_platform_plan: "void",
  schedule_boleto_reconciliation: "void",
  set_automation_rule: "void",
  set_integration_enabled: "void",
  settle_receivable: "void",
  update_organization_member: "void",
  update_organization_settings: "void",
} as const;

type RpcName = keyof typeof functions;
type Role = "authenticated" | "service_role";
export type DatabaseIdentity = { userId: string; sessionId: string; assurance: "aal1" | "aal2" };
export type DataError = { code: string; message: string };
type DataResult<T> = { data: T; count: number | null; error: null } | { data: null; count: null; error: DataError };
// Existing queries can supply precise result shapes with returns<T>().
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Unspecified = any;
type Row = Record<string, Unspecified>;
type First<T> = T extends (infer Item)[] ? Item : T;
type Values = Record<string, unknown>;
type Selection = { count?: "exact"; head?: boolean };
type Operator = "eq" | "gt" | "gte" | "lt" | "lte" | "ilike" | "in" | "is" | "is-not";
type Filter = { column: string; operator: Operator; value: unknown };
type Order = { column: string; ascending: boolean; nullsFirst?: boolean };
type Cardinality = "multiple" | "one" | "zero-or-one";
type Projection = { field: string } | { table: string; label: string; inner: boolean; fields: Projection[] };
type SelectedFields = { columns: string[]; joins: string[]; filters: Filter[] };

type Relation = { table: Table; columns: readonly (readonly [from: string, to: string])[]; many?: boolean };

const relations: Partial<Record<Table, Record<string, Relation>>> = {
  inventory_movements: { product_variants: { table: "product_variants", columns: [["organization_id", "organization_id"], ["variant_id", "id"]] } },
  inventory_positions: { products: { table: "products", columns: [["organization_id", "organization_id"], ["product_id", "id"]] } },
  organization_members: { organizations: { table: "organizations", columns: [["organization_id", "id"]] } },
  payables: { suppliers: { table: "suppliers", columns: [["organization_id", "organization_id"], ["supplier_id", "id"]] } },
  product_variants: { products: { table: "products", columns: [["organization_id", "organization_id"], ["product_id", "id"]] } },
  products: { product_variants: { table: "product_variants", columns: [["organization_id", "organization_id"], ["id", "product_id"]], many: true } },
  purchase_order_items: { product_variants: { table: "product_variants", columns: [["organization_id", "organization_id"], ["variant_id", "id"]] } },
  purchase_orders: { suppliers: { table: "suppliers", columns: [["organization_id", "organization_id"], ["supplier_id", "id"]] } },
  receivables: {
    customers: { table: "customers", columns: [["organization_id", "organization_id"], ["customer_id", "id"]] },
    sales: { table: "sales", columns: [["organization_id", "organization_id"], ["sale_id", "id"]] },
  },
  sale_items: { product_variants: { table: "product_variants", columns: [["organization_id", "organization_id"], ["variant_id", "id"]] } },
  sales: { customers: { table: "customers", columns: [["organization_id", "organization_id"], ["customer_id", "id"]] } },
};

const sqlOperators = { eq: "=", gt: ">", gte: ">=", lt: "<", lte: "<=", ilike: "ILIKE" } as const;

function identifier(name: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error("Invalid database identifier");
  return `"${name}"`;
}

function qualified(alias: string, column: string) {
  return `${identifier(alias)}.${identifier(column)}`;
}

function splitList(value: string) {
  const result: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let cursor = 0; cursor < value.length; cursor++) {
    const character = value[cursor];
    if (quoted && character === "\\") cursor += 1;
    else if (character === '"') quoted = !quoted;
    else if (!quoted && character === "(") depth += 1;
    else if (!quoted && character === ")") {
      depth -= 1;
      if (depth < 0) throw new Error("Invalid database expression");
    } else if (!quoted && depth === 0 && character === ",") {
      result.push(value.slice(start, cursor).trim());
      start = cursor + 1;
    }
  }
  if (quoted || depth !== 0) throw new Error("Invalid database expression");
  result.push(value.slice(start).trim());
  return result;
}

function fields(value: string): Projection[] {
  return splitList(value).map((field) => {
    const relation = /^([a-z_][a-z0-9_]*:)?([a-z_][a-z0-9_]*)(!inner)?\((.*)\)$/.exec(field);
    if (relation) return {
      table: relation[2],
      label: relation[1]?.slice(0, -1) ?? relation[2],
      inner: Boolean(relation[3]),
      fields: fields(relation[4]),
    };
    if (field !== "*") identifier(field);
    return { field };
  });
}

function expressionValue(value: string): string {
  if (!value.startsWith('"')) return value;
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== "string") throw new Error("Invalid database filter");
  return parsed;
}

function parseFilter(value: string): Filter {
  const expression = /^([a-z_][a-z0-9_]*)\.(eq|ilike|is|in)\.(.+)$/s.exec(value);
  if (!expression) throw new Error("Invalid database filter");
  const [, column, operator, argument] = expression;
  if (operator === "is" && argument === "null") return { column, operator, value: null };
  if (operator === "is") throw new Error("Unsupported database filter");
  if (operator === "in") {
    if (!argument.startsWith("(") || !argument.endsWith(")")) throw new Error("Invalid database filter");
    return { column, operator, value: splitList(argument.slice(1, -1)).map(expressionValue) };
  }
  return { column, operator: operator === "eq" ? "eq" : "ilike", value: expressionValue(argument) };
}

function databaseValue(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return value;
}

class Statement {
  readonly params: unknown[] = [];
  private aliases = 0;

  alias(prefix: string) { return prefix + this.aliases++; }

  parameter(value: unknown) {
    this.params.push(databaseValue(value));
    return "$" + this.params.length;
  }

  filter(alias: string, filter: Filter) {
    const column = qualified(alias, filter.column);
    const { operator, value } = filter;
    if (operator === "is" || operator === "is-not") return `${column} IS ${operator === "is-not" ? "NOT " : ""}NULL`;
    if (operator === "in") {
      if (!Array.isArray(value)) throw new Error("Invalid database filter");
      return value.length
        ? `${column} IN (${value.map((item) => this.parameter(item)).join(", ")})`
        : "FALSE";
    }
    return `${column} ${sqlOperators[operator]} ${this.parameter(value)}`;
  }
}

function where(conditions: string[]) {
  return conditions.length ? " WHERE " + conditions.join(" AND ") : "";
}

function selectFields(statement: Statement, table: Table, alias: string, projection: Projection[], filters: Filter[]): SelectedFields {
  const columns: string[] = [];
  const joins: string[] = [];
  const rootFilters = filters.filter((filter) => !filter.column.includes("."));
  for (const item of projection) {
    if ("field" in item) {
      columns.push(item.field === "*" ? `${identifier(alias)}.*` : qualified(alias, item.field));
      continue;
    }
    const mapping = relations[table]?.[item.table];
    if (!mapping || !Object.hasOwn(relations[table]!, item.table)) throw new Error("Unsupported database relationship");
    const related = statement.alias("related");
    const record = statement.alias("record");
    const embedded = statement.alias("embedded");
    const nestedFilters = filters.flatMap((filter) => {
      const prefix = item.label + ".";
      return filter.column.startsWith(prefix)
        ? [{ ...filter, column: filter.column.slice(prefix.length) }]
        : [];
    });
    const nested = selectFields(statement, mapping.table, related, item.fields, nestedFilters);
    const conditions = [
      ...mapping.columns.map(([source, target]) => `${qualified(alias, source)} = ${qualified(related, target)}`),
      ...nested.filters.map((filter) => statement.filter(related, filter)),
    ];
    const query = `SELECT ${nested.columns.join(", ")} FROM public.${identifier(mapping.table)} AS ${identifier(related)}${nested.joins.join("")}${where(conditions)}`;
    const value = mapping.many
      ? `coalesce(jsonb_agg(to_jsonb(${identifier(record)})), '[]'::jsonb)`
      : `to_jsonb(${identifier(record)})`;
    const having = mapping.many && item.inner ? " HAVING count(*) > 0" : "";
    joins.push(` ${item.inner ? "INNER" : "LEFT"} JOIN LATERAL (SELECT ${value} AS "value" FROM (${query}) AS ${identifier(record)}${having}) AS ${identifier(embedded)} ON true`);
    columns.push(`${qualified(embedded, "value")} AS ${identifier(item.label)}`);
  }
  for (const filter of filters) {
    if (filter.column.includes(".") && !projection.some((item) => "label" in item && filter.column.startsWith(item.label + "."))) {
      throw new Error("Filter relationship is not selected");
    }
  }
  return { columns, joins, filters: rootFilters };
}

async function execute<T>(role: Role, identity: DatabaseIdentity | undefined, query: (connection: PoolClient) => Promise<T>, stableSnapshot = false) {
  const connection = await getDatabasePool().connect();
  let discard = false;
  try {
    await connection.query(stableSnapshot ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
    await connection.query(`SET LOCAL ROLE ${identifier(role)}; SET LOCAL TIME ZONE 'UTC'`);
    const claims = identity ? { sub: identity.userId, session_id: identity.sessionId, aal: identity.assurance } : {};
    await connection.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    const result = await query(connection);
    await connection.query("COMMIT");
    return result;
  } catch (error) {
    try { await connection.query("ROLLBACK"); } catch { discard = true; }
    throw error;
  } finally {
    connection.release(discard);
  }
}

function failed<T>(error: unknown): DataResult<T> {
  const details = error as { code?: string; message?: string };
  return {
    data: null,
    count: null,
    error: { code: details?.code ?? "DATABASE_ERROR", message: details?.message ?? "Falha ao acessar o banco de dados." },
  };
}

function result<T>(values: unknown[], cardinality: Cardinality, count: number | null): DataResult<T> {
  if (cardinality === "multiple") return { data: values as T, count, error: null };
  if (values.length > 1 || (values.length === 0 && cardinality === "one")) {
    return failed({ code: "DATA_CARDINALITY", message: "A consulta não retornou um registro único." });
  }
  return { data: (values[0] ?? null) as T, count, error: null };
}

class PendingQuery<T> implements PromiseLike<DataResult<T>> {
  constructor(private readonly run: (cardinality: Cardinality) => Promise<DataResult<T>>, private readonly cardinality: Cardinality = "multiple") {}

  returns<Result>() {
    return this as unknown as PendingQuery<Result>;
  }

  single() { return new PendingQuery<First<T>>(this.run as (cardinality: Cardinality) => Promise<DataResult<First<T>>>, "one"); }

  maybeSingle() {
    return new PendingQuery<First<T> | null>(this.run as (cardinality: Cardinality) => Promise<DataResult<First<T> | null>>, "zero-or-one");
  }

  then<Resolved = DataResult<T>, Rejected = never>(
    onfulfilled?: ((value: DataResult<T>) => Resolved | PromiseLike<Resolved>) | null,
    onrejected?: ((reason: unknown) => Rejected | PromiseLike<Rejected>) | null,
  ): PromiseLike<Resolved | Rejected> {
    return this.run(this.cardinality).then(onfulfilled, onrejected);
  }
}

class TableQuery<T = Row[]> implements PromiseLike<DataResult<T>> {
  private projection?: string;
  private selection: Selection = {};
  private readonly filters: Filter[] = [];
  private readonly alternatives: string[] = [];
  private readonly ordering: Order[] = [];
  private pageOffset = 0;
  private pageLimit?: number;
  private write?: { operation: "insert" | "update" | "upsert"; values: Values; onConflict?: string; ignoreDuplicates?: boolean };

  constructor(private readonly table: Table, private readonly role: Role, private readonly identity?: DatabaseIdentity) {}

  select(fields?: string, options?: Selection & { head?: false }): this;
  select(fields: string, options: Selection & { head: true }): TableQuery<null>;
  select(fields = "*", options: Selection = {}): this | TableQuery<null> {
    this.projection = fields;
    this.selection = options;
    return this;
  }

  private addFilter(column: string, operator: Operator, value: unknown) {
    this.filters.push({ column, operator, value });
    return this;
  }

  eq(column: string, value: unknown) { return this.addFilter(column, "eq", value); }
  gt(column: string, value: unknown) { return this.addFilter(column, "gt", value); }
  gte(column: string, value: unknown) { return this.addFilter(column, "gte", value); }
  lt(column: string, value: unknown) { return this.addFilter(column, "lt", value); }
  lte(column: string, value: unknown) { return this.addFilter(column, "lte", value); }
  ilike(column: string, value: string) { return this.addFilter(column, "ilike", value); }
  in(column: string, value: readonly unknown[]) { return this.addFilter(column, "in", value); }
  not(column: string, operator: "is", value: null) {
    if (operator !== "is" || value !== null) throw new Error("Unsupported database filter");
    return this.addFilter(column, "is-not", value);
  }

  or(filters: string) {
    this.alternatives.push(filters);
    return this;
  }

  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.ordering.push({ column, ascending: options?.ascending ?? true, nullsFirst: options?.nullsFirst });
    return this;
  }

  limit(count: number) {
    this.pageLimit = count;
    return this;
  }

  range(from: number, to: number) {
    this.pageOffset = from;
    this.pageLimit = to - from + 1;
    return this;
  }

  insert(values: Values) { this.write = { operation: "insert", values }; return this; }
  update(values: Values) { this.write = { operation: "update", values }; return this; }
  upsert(values: Values, options: { onConflict: string; ignoreDuplicates?: boolean }) {
    this.write = { operation: "upsert", values, ...options };
    return this;
  }

  returns<Result>() { return this as unknown as TableQuery<Result>; }
  single() { return new PendingQuery<T>((cardinality) => this.run(cardinality)).single(); }
  maybeSingle() { return new PendingQuery<T>((cardinality) => this.run(cardinality)).maybeSingle(); }

  then<Resolved = DataResult<T>, Rejected = never>(
    onfulfilled?: ((value: DataResult<T>) => Resolved | PromiseLike<Resolved>) | null,
    onrejected?: ((reason: unknown) => Rejected | PromiseLike<Rejected>) | null,
  ): PromiseLike<Resolved | Rejected> {
    return this.run("multiple").then(onfulfilled, onrejected);
  }

  private conditions(statement: Statement, alias: string, filters: Filter[]) {
    return [
      ...filters.map((filter) => statement.filter(alias, filter)),
      ...this.alternatives.map((expression) => "(" + splitList(expression)
        .map((item) => statement.filter(alias, parseFilter(item))).join(" OR ") + ")"),
    ];
  }

  private async fetch(connection: PoolClient, cardinality: Cardinality) {
    const statement = new Statement();
    const alias = "source";
    const parts = selectFields(statement, this.table, alias, fields(this.projection ?? "*"), this.filters);
    const source = ` FROM public.${identifier(this.table)} AS ${identifier(alias)}` + parts.joins.join("")
      + where(this.conditions(statement, alias, parts.filters));
    const count = this.selection.count
      ? Number((await connection.query<{ count: string }>("SELECT count(*) AS count" + source, statement.params)).rows[0].count)
      : null;
    if (this.selection.head) return { data: null as T, count, error: null };
    const order = this.ordering.map(({ column, ascending, nullsFirst }) => {
      const placement = nullsFirst === undefined ? "" : nullsFirst ? " NULLS FIRST" : " NULLS LAST";
      return qualified(alias, column) + (ascending ? " ASC" : " DESC") + placement;
    });
    if (!Number.isSafeInteger(this.pageOffset) || this.pageOffset < 0) throw new Error("Invalid database offset");
    const limit = this.pageLimit ?? (cardinality === "multiple" ? 1000 : 2);
    if (!Number.isSafeInteger(limit) || limit < 0) throw new Error("Invalid database limit");
    const query = `SELECT ${parts.columns.join(", ")}${source}`
      + (order.length ? " ORDER BY " + order.join(", ") : "")
      + " LIMIT " + statement.parameter(Math.min(1000, limit))
      + (this.pageOffset ? " OFFSET " + statement.parameter(this.pageOffset) : "");
    const { rows } = await connection.query<{ value: unknown }>(
      `SELECT to_jsonb(record) AS value FROM (${query}) AS record`, statement.params,
    );
    return result<T>(rows.map(({ value }) => value), cardinality, count);
  }

  private async modify(connection: PoolClient, cardinality: Cardinality, write: NonNullable<TableQuery<T>["write"]>) {
    const statement = new Statement();
    const alias = "source";
    const entries = Object.entries(write.values).filter(([, value]) => value !== undefined);
    if (!entries.length) throw new Error("Missing values for database operation");
    const names = entries.map(([name]) => identifier(name));
    const values = entries.map(([, value]) => statement.parameter(value));
    const table = `public.${identifier(this.table)} AS ${identifier(alias)}`;
    let query: string;
    if (write.operation === "update") {
      const conditions = this.conditions(statement, alias, this.filters);
      if (!conditions.length) throw new Error("A filtered database update is required");
      const assignments = names.map((name, index) => name + " = " + values[index]);
      query = `UPDATE ${table} SET ${assignments.join(", ")}${where(conditions)}`;
    } else {
      if (this.filters.length || this.alternatives.length) throw new Error("Insert filters are not supported");
      query = `INSERT INTO ${table} (${names.join(", ")}) VALUES (${values.join(", ")})`;
      if (write.operation === "upsert") {
        const conflict = splitList(write.onConflict ?? "").map(identifier);
        const assignments = names.filter((name) => !conflict.includes(name)).map((name) => `${name} = EXCLUDED.${name}`);
        query += ` ON CONFLICT (${conflict.join(", ")}) `;
        query += write.ignoreDuplicates || !assignments.length ? "DO NOTHING" : "DO UPDATE SET " + assignments.join(", ");
      }
    }
    if (!this.projection) {
      await connection.query(query, statement.params);
      return { data: null as T, count: null, error: null };
    }
    const columns = fields(this.projection).map((field) => {
      if (!("field" in field)) throw new Error("Embedded returning rows are not supported");
      return field.field === "*" ? `${identifier(alias)}.*` : qualified(alias, field.field);
    });
    const { rows } = await connection.query<{ value: unknown }>(
      `WITH record AS (${query} RETURNING ${columns.join(", ")}) SELECT to_jsonb(record) AS value FROM record`, statement.params,
    );
    const returned = result<T>(rows.map(({ value }) => value), cardinality, null);
    if (returned.error) throw returned.error;
    return returned;
  }

  private async run(cardinality: Cardinality): Promise<DataResult<T>> {
    try {
      if (!tables.includes(this.table)) throw new Error("Unsupported database table");
      const write = this.write;
      return await execute(this.role, this.identity, (connection) => write
        ? this.modify(connection, cardinality, write)
        : this.fetch(connection, cardinality), !write && this.selection.count === "exact");
    } catch (error) {
      return failed(error);
    }
  }
}

class DataClient {
  constructor(private readonly role: Role, private readonly identity?: DatabaseIdentity) {}

  from(table: Table) { return new TableQuery(table, this.role, this.identity); }

  rpc(name: RpcName, values: Values = {}) {
    return new PendingQuery<Unspecified>(async (cardinality) => {
      try {
        if (!Object.hasOwn(functions, name)) throw new Error("Unsupported database routine");
        const statement = new Statement();
        const arguments_ = Object.entries(values).filter(([, value]) => value !== undefined)
          .map(([key, value]) => `${identifier(key)} => ${statement.parameter(value)}`).join(", ");
        const call = `public.${identifier(name)}(${arguments_})`;
        return await execute(this.role, this.identity, async (connection) => {
          if (functions[name] === "void") {
            await connection.query(`SELECT ${call}`, statement.params);
            return { data: null, count: null, error: null };
          }
          if (functions[name] === "rows") {
            const { rows } = await connection.query<{ value: unknown }>(
              `SELECT to_jsonb(record) AS value FROM ${call} AS record`, statement.params,
            );
            return result(rows.map(({ value }) => value), cardinality, null);
          }
          const { rows } = await connection.query<{ value: unknown }>(
            `SELECT to_jsonb(${call}) AS value`, statement.params,
          );
          return { data: rows[0].value, count: null, error: null };
        });
      } catch (error) {
        return failed(error);
      }
    });
  }
}

export type { DataClient };

export function createDataClient(identity: DatabaseIdentity): DataClient {
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!uuid.test(identity.userId) || !uuid.test(identity.sessionId) || !["aal1", "aal2"].includes(identity.assurance)) {
    throw new Error("Sessão da aplicação inválida.");
  }
  return new DataClient("authenticated", identity);
}

export function createAdminDataClient(): DataClient {
  return new DataClient("service_role");
}
