"use client";

import { useActionState, useEffect, useState } from "react";
import { redeemPortalLink } from "../actions";
import styles from "../portal.module.css";

export function RedeemForm() {
  const [token, setToken] = useState("");
  const [state, action, pending] = useActionState(redeemPortalLink, {});

  useEffect(() => {
    function readFragment() {
      const fragment = window.location.hash.slice(1);
      setToken(/^[A-Za-z0-9_-]{43}$/.test(fragment) ? fragment : "");
    }
    readFragment();
    window.addEventListener("hashchange", readFragment);
    return () => window.removeEventListener("hashchange", readFragment);
  }, []);

  return (
    <form action={action} onSubmit={() => {
      const { hash, pathname, search } = window.location;
      if (hash) History.prototype.replaceState.call(window.history, window.history.state, "", pathname + search);
    }}>
      <input type="hidden" name="token" value={token} />
      {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
      <button className="button button-primary" type="submit" disabled={!token || pending}>
        {pending ? "Validando acesso…" : "Acessar minhas compras"}
      </button>
    </form>
  );
}
