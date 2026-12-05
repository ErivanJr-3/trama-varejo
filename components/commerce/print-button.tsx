"use client"

import { Printer } from "lucide-react"
import styles from "./commerce.module.css"

export function PrintButton() {
  return <button type="button" className={"button " + styles.printControls} onClick={() => window.print()}>
    <Printer size={16} /> Imprimir comprovante
  </button>
}
