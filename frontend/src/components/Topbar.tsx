import { Icon } from './Icon'

export function Topbar({ refreshedAt, pageTitle, sourceLabel }: { refreshedAt: Date; pageTitle: string; sourceLabel: string }) {
  return <header className="topbar">
    <div className="topbar-title"><div><div className="breadcrumb">PANAAH <Icon name="chevron" size={13} /> OPERATIONS</div><h1>{pageTitle}</h1></div></div>
    <div className="topbar-actions"><span className="exercise-pill"><i /> Exercise active</span><span className="source-pill" role="status"><span className="source-dot" /> {sourceLabel}</span><div className="refresh-info"><Icon name="clock" size={15} /><span><small>Last refreshed</small><b>{refreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b></span></div><div className="profile"><span className="avatar">C</span><span><b>Coordinator</b><small>Exercise operator</small></span></div></div>
  </header>
}
