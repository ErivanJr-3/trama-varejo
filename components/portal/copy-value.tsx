"use client";

import { useState } from "react";
import { Clipboard } from "lucide-react";
import styles from "@/app/portal/portal.module.css";

export function CopyValue({ value, label }: { value: string; label: string }) {
  const [result, setResult] = useState<"copied" | "error" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("copied");
    } catch {
      setResult("error");
    }
  }

  return (
    <span>
      <button type="button" className={styles.copy} onClick={copy} aria-label={label}>
        <Clipboard size={14} aria-hidden />
        {label}
      </button>
      {result === "error" && <input className="field" readOnly aria-label="Valor para copiar" value={value} onFocus={event => event.currentTarget.select()} />}
      <span className="sr-only" role="status">{result === "copied" ? "Copiado." : result === "error" ? "Selecione o valor para copiar." : ""}</span>
    </span>
  );
}
