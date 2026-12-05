"use client";

import { Link2 } from "lucide-react";
import { useActionState } from "react";
import { issuePortalLink } from "@/app/portal/actions";
import { PortalCopyButton } from "./copy-button";
import styles from "@/app/portal/portal.module.css";

export function CustomerPortalLink({ customerId, workspaceId }: { customerId: string; workspaceId: string }) {
  const [state, action, pending] = useActionState(issuePortalLink, {});

  return (
    <section className={`card ${styles.shareCard}`} aria-label="Portal do cliente">
      <div>
        <h2>Portal do cliente</h2>
        <p>Compartilhe um link de uso único para consultar compras, parcelas e boletos. O link vence em 30 minutos.</p>
      </div>
      <form action={action}>
        <input type="hidden" name="organization" value={workspaceId} />
        <input type="hidden" name="customer" value={customerId} />
        <button className="button" type="submit" disabled={pending}>
          <Link2 aria-hidden /> {pending ? "Gerando link…" : "Gerar link de acesso"}
        </button>
      </form>
      {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
      {state.link && (
        <div className={styles.sharedLink}>
          <input className="field" aria-label="Link de acesso do cliente" readOnly value={state.link}
            onFocus={(event) => event.currentTarget.select()} />
          <PortalCopyButton key={state.link} value={state.link} label="Copiar link" />
        </div>
      )}
    </section>
  );
}
