"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { requestDemo } from "@/app/demonstracao/actions";
import styles from "./institutional.module.css";

export function DemoForm() {
  const [state, action, pending] = useActionState(requestDemo, null);

  if (state?.status === "success") {
    return <p role="status" className={styles.demoStatus}>{state.message}</p>;
  }

  return (
    <form className={styles.demoForm} action={action}>
      <label htmlFor="storeName">
        Nome da loja
        <input id="storeName" name="storeName" required minLength={2} maxLength={120} autoComplete="organization" />
      </label>
      <label htmlFor="demoEmail">
        E-mail para contato
        <input id="demoEmail" name="email" type="email" required maxLength={254} autoComplete="email" />
      </label>
      <label className={styles.decoy} htmlFor="demoWebsite" aria-hidden="true">
        Site
        <input id="demoWebsite" name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <label className={styles.consent} htmlFor="demoConsent">
        <input id="demoConsent" name="consent" type="checkbox" required />
        <span>Autorizo o contato sobre esta demonstração. Consulte a <Link href="/privacidade">política de privacidade</Link>.</span>
      </label>
      <button type="submit" className={styles.button} disabled={pending}>
        {pending ? "Enviando…" : "Enviar solicitação"} <ArrowRight size={16} aria-hidden="true" />
      </button>
      {state?.status === "error" && <p role="alert" className={styles.demoStatus}>{state.message}</p>}
    </form>
  );
}
