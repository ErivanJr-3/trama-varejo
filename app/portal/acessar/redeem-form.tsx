"use client";

import { useActionState, useEffect, useRef } from "react";
import { redeemPortalLink } from "../actions";
import styles from "../portal.module.css";

export function RedeemForm() {
  const tokenField = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState(redeemPortalLink, {});

  useEffect(() => {
    function readFragment() {
      const token = window.location.hash.slice(1);
      if (tokenField.current && /^[A-Za-z0-9_-]{43}$/.test(token)) {
        tokenField.current.defaultValue = token;
        tokenField.current.value = token;
      }
      if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    }
    readFragment();
    window.addEventListener("hashchange", readFragment);
    return () => window.removeEventListener("hashchange", readFragment);
  }, []);

  return (
    <form action={action}>
      <input ref={tokenField} type="hidden" name="token" />
      {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
      <button className="button button-primary" type="submit" disabled={pending}>
        {pending ? "Validando acesso…" : "Acessar minhas compras"}
      </button>
    </form>
  );
}
