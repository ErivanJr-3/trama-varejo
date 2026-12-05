"use client";

import { ArrowDownLeft, Box, ChevronDown, LayoutGrid, PackageCheck, ReceiptText, ShoppingBag, TrendingUp, UsersRound, WalletCards } from "lucide-react";
import { useState } from "react";
import styles from "./institutional.module.css";

const views = [
  {
    title: "Visão geral",
    icon: LayoutGrid,
    heading: "Visão geral",
    stats: [["Faturamento", "R$ 24.580"], ["Vendas", "148"], ["Ticket médio", "R$ 166"]],
  },
  {
    title: "Estoque",
    icon: Box,
    heading: "Posição de estoque",
    stats: [["Peças", "366"], ["Variações", "24"], ["Estoque baixo", "3"]],
  },
  {
    title: "Cobranças",
    icon: WalletCards,
    heading: "Contas a receber",
    stats: [["Em aberto", "R$ 5.280"], ["Recebido", "R$ 8.390"], ["Em atraso", "R$ 620"]],
  },
] as const;

const inventory = [
  ["Camisa de linho", "Areia · M", "24 peças"],
  ["Calça reta", "Preto · 42", "12 peças"],
  ["Regata canelada", "Oliva · P", "3 peças"],
];

const payments = [
  ["Parcela 2 de 3", "Pedido 0128", "A receber"],
  ["Parcela 1 de 2", "Pedido 0127", "Recebido"],
  ["Parcela 1 de 1", "Pedido 0115", "Em atraso"],
];

export function DemoPreview() {
  const [view, setView] = useState(0);
  const active = views[view];

  return (
    <div className={styles.stage}>
      <div className={styles.stageGrid} aria-hidden="true" />
      <div className={styles.previewTools} role="group" aria-label="Áreas da demonstração">
        {views.map(({ title, icon: Icon }, index) => (
          <button key={title} type="button" aria-pressed={view === index} onClick={() => setView(index)}>
            <Icon size={14} aria-hidden="true" />
            {title}
          </button>
        ))}
      </div>
      <div className={styles.preview} aria-label="Exemplo ilustrativo da Trama">
        <div className={styles.previewRail} aria-hidden="true">
          <span className={styles.previewLogo}>t.</span>
          <LayoutGrid size={16} className={view === 0 ? styles.railSelected : undefined} />
          <ShoppingBag size={16} />
          <UsersRound size={16} />
          <Box size={16} className={view === 1 ? styles.railSelected : undefined} />
          <WalletCards size={16} className={view === 2 ? styles.railSelected : undefined} />
          <span className={styles.previewAvatar}>CL</span>
        </div>
        <div className={styles.previewContent} aria-live="polite">
          <div className={styles.previewTopbar}>
            <span>Casa Linha <ChevronDown size={10} aria-hidden="true" /></span>
            <small>Demonstração</small>
          </div>
          <div className={styles.previewBody}>
            <div className={styles.previewHeading}>
              <div><p>Operação da loja</p><h2>{active.heading}</h2></div>
              <span>Este mês</span>
            </div>
            <div className={styles.previewStats}>
              {active.stats.map(([label, value]) => (
                <div key={label}><span>{label}</span><strong>{value}</strong></div>
              ))}
            </div>
            {view === 0 ? (
              <div className={styles.mockPanel}>
                <div className={styles.mockPanelTitle}>
                  <span>Desempenho de vendas</span>
                  <TrendingUp size={14} aria-hidden="true" />
                </div>
                <div className={styles.chart} role="img" aria-label="Gráfico ilustrativo de vendas semanais com tendência de alta">
                  <div className={styles.chartAxis} aria-hidden="true"><span>8 mil</span><span>6 mil</span><span>4 mil</span><span>2 mil</span></div>
                  <div className={styles.chartPlot} aria-hidden="true">
                    {[29, 45, 38, 61, 56, 73, 86, 68, 91].map((height, index) => (
                      <span className={index === 6 ? styles.chartHighlight : undefined} style={{ height: `${height}%` }} key={index} />
                    ))}
                  </div>
                </div>
                <div className={styles.chartFooter} aria-hidden="true"><span>Semana 1</span><span>Semana 2</span><span>Semana 3</span><span>Semana 4</span></div>
              </div>
            ) : (
              <div className={styles.mockPanel}>
                <div className={styles.mockPanelTitle}>{view === 1 ? "Variações" : "Parcelas recentes"}</div>
                <ul className={styles.sampleRows}>
                  {(view === 1 ? inventory : payments).map(([label, detail, status]) => (
                    <li key={detail}>
                      <span className={styles.sampleIcon}>{view === 1 ? <Box size={15} /> : <ReceiptText size={15} />}</span>
                      <span><strong>{label}</strong><small>{detail}</small></span>
                      <span className={styles.sampleStatus}>{status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className={styles.stageNote} aria-hidden="true">
        <span>{view === 2 ? <ArrowDownLeft size={17} /> : <PackageCheck size={17} />}</span>
        <div><strong>{view === 2 ? "Parcela recebida" : "Venda registrada"}</strong><small>{view === 2 ? "Status atualizado" : "Estoque atualizado"}</small></div>
      </div>
    </div>
  );
}
