import { Layers3 } from "lucide-react"

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="trama-brand" aria-label="Trama">
      <span className="trama-mark"><Layers3 size={19} strokeWidth={2.1} aria-hidden /></span>
      {!compact && <span className="trama-wordmark" aria-hidden>trama<span>.</span></span>}
    </span>
  )
}
