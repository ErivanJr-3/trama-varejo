"use client";

import { useActionState } from "react";
import { Link2 } from "lucide-react";
import { issuePortalLink } from "@/app/portal/actions";
import { CopyValue } from "./copy-value";
import styles from "@/app/portal/portal.module.css";

export function IssuePortalLink({ organizationId, customerId }: { organizationId: string; customerId: string }) {
  const [state, action, pending] = useActionState(issuePortalLink, {});

  return (
    <form action={action} className={styles.issuer}>
      <input name="organization" type="hidden" value={organizationId} />
      <input name="customer" type="hidden" value={customerId} />
      <p className={styles.hint}>Compartilhe o link em um canal privado. Ele pode ser usado uma vez e vence em 30 minutos.</p>
      <button className="button" type="submit" disabled={pending}>
        <Link2 size={16} aria-hidden />
        {pending ? "Gerando link…" : "Gerar link do portal"}
      </button>
      {state.error && <p className={styles.error} role="alert">{state.error}</p>}
      {state.link && (
        <>
          <label className="field">
            Link temporário
            <input readOnly value={state.link} onFocus={event => event.currentTarget.select()} />
          </label>
          <CopyValue key={state.link} value={state.link} label="Copiar link" />
        </>
      )}
    </form>
  );
}
