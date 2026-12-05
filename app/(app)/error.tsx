"use client"

import { AlertCircle } from "lucide-react"

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <section className="card empty-state" role="alert">
    <AlertCircle size={26} style={{ justifySelf: "center" }} />
    <strong>Não foi possível carregar esta página.</strong>
    <p>Se o problema continuar, tente novamente mais tarde.</p>
    <button className="button button-primary" onClick={reset}>Tentar novamente</button>
  </section>
}
