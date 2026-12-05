"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function PortalCopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <button className="button" type="button" onClick={copy} aria-live="polite">
      {state === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
      {state === "copied" ? "Copiado" : state === "failed" ? "Tentar copiar novamente" : label}
    </button>
  );
}
