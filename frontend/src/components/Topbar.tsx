import { Icon } from './Icon'
import type { RefObject } from 'react'

export function Topbar({ refreshedAt, onMenu, pageTitle, navOpen, menuRef }: { refreshedAt: Date; onMenu: () => void; pageTitle: string; navOpen: boolean; menuRef: RefObject<HTMLButtonElement | null> }) {
  return <header className="topbar">
    <div className="topbar-title"><button ref={menuRef} type="button" className="icon-button navigation-menu" onClick={onMenu} aria-label={navOpen ? 'Collapse navigation' : 'Open navigation'} aria-expanded={navOpen} aria-controls="main-sidebar"><Icon name="menu" /></button><div><div className="breadcrumb">PANAAH <Icon name="chevron" size={13} /> OPERATIONS</div><h1>{pageTitle}</h1></div></div>
    <div className="topbar-actions"><span className="exercise-pill"><i /> Exercise active</span><span className="source-pill"><span className="source-dot" /> LOCAL FIXTURES</span><div className="refresh-info"><Icon name="clock" size={15} /><span><small>Last refreshed</small><b>{refreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b></span></div><span className="notification-placeholder" role="img" aria-label="Notifications are unavailable in this exercise" title="Notifications unavailable"><Icon name="bell" /></span><div className="profile"><span className="avatar">DC</span><span><b>Demo Coordinator</b><small>Exercise operator</small></span></div></div>
  </header>
}
