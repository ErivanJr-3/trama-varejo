import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dateTimeLabel, money } from "@/lib/dashboard/format";
import { getWorkspace } from "@/lib/workspace";

export const metadata: Metadata = { title: "Assinatura" };

type Subscription = { plan: string; monthly_price_cents: number | null; started_at: string; trial_ends_at: string | null };

export default async function SubscriptionPage() {
  const { supabase, organization, role } = await getWorkspace();
  if (role !== "owner") notFound();
  const { data, error } = await supabase.rpc("organization_platform_subscription", { p_organization_id: organization.id });
  if (error) throw new Error("Não foi possível consultar o plano da loja.");
  const subscription = data as Subscription | null;
  return <>
    <header className="page-heading">
      <div><h1>Assinatura</h1><p>Veja o plano e a avaliação da sua loja.</p></div>
    </header>
    {subscription ? <section className="card max-w-2xl p-5" aria-labelledby="current-plan">
      <h2 id="current-plan" className="mb-4 text-xl font-extrabold">{subscription.plan}</h2>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div><dt className="muted">Vinculado em</dt><dd className="font-semibold">{dateTimeLabel(subscription.started_at)}</dd></div>
        <div><dt className="muted">Fim da avaliação</dt><dd className="font-semibold">{subscription.trial_ends_at ? dateTimeLabel(subscription.trial_ends_at) : "Sem período de avaliação"}</dd></div>
        <div><dt className="muted">Preço mensal de referência</dt><dd className="font-semibold">{subscription.monthly_price_cents === null ? "A definir" : money(subscription.monthly_price_cents)}</dd></div>
      </dl>
      <p className="muted mt-4">A cobrança automática da assinatura ainda está em preparação.</p>
    </section> : <p className="card empty-state">A sua loja aguarda a atribuição de um plano.</p>}
  </>;
}
