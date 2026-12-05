export default function Loading() {
  return <div aria-busy="true" aria-label="Carregando página" className="loading-workspace">
    <div className="loading-line" />
    <div className="loading-metrics"><div /><div /><div /><div /></div>
    <div className="loading-panel" />
  </div>
}
