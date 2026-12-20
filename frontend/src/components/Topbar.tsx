import { Icon } from './Icon'

export function Topbar({ pageTitle, sourceLabel }: { pageTitle: string; sourceLabel: string }) {
  return <header className="topbar">
    <div className="topbar-title"><div><div className="breadcrumb">PANAAH <Icon name="chevron" size={13} /> OPERATIONS</div><h1>{pageTitle}</h1></div></div>
    <div className="topbar-actions"><span className="exercise-pill">EXERCISE ONLY</span><span className="source-pill" role="status"><span className="source-dot" /> {sourceLabel}</span></div>
  </header>
}
