import type { IconName } from './Icon'
import { Icon } from './Icon'
import type { PageId } from '../types'
import type { RefObject } from 'react'

const links: { label: string; icon: IconName; page?: PageId }[] = [
  { label: 'Mission Control', icon: 'grid', page: 'mission-control' },
  { label: 'Incidents', icon: 'alert', page: 'incidents' },
  { label: 'Network Map', icon: 'map', page: 'network-map' },
  { label: 'Rescue Teams', icon: 'team', page: 'rescue-teams' },
  { label: 'Safe Havens', icon: 'home', page: 'safe-havens' },
  { label: 'Rescue Operations', icon: 'activity', page: 'rescue-operations' },
  { label: 'Simulation Lab', icon: 'flask', page: 'simulation-lab' },
  { label: 'Sarathi', icon: 'shield', page: 'sarathi' },
  { label: 'Activity Timeline', icon: 'activity', page: 'activity-timeline' },
  { label: 'Exercise Reports', icon: 'grid', page: 'exercise-reports' },
]

export function Sidebar({ open, mobile, onClose, onToggle, menuRef, activePage, onNavigate }: { open: boolean; mobile: boolean; onClose: () => void; onToggle: () => void; menuRef: RefObject<HTMLButtonElement | null>; activePage: PageId; onNavigate: (page: PageId) => void }) {
  return <>
    <div className={`sidebar-scrim ${open && mobile ? 'visible' : ''}`} aria-hidden="true" onClick={onClose} />
    <aside id="main-sidebar" className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand"><span className="brand-mark"><Icon name="shield" size={23} /></span><span className="brand-copy"><b>panaah</b><small>WINTER RESPONSE</small></span>
        <button ref={menuRef} type="button" className="icon-button navigation-menu" onClick={onToggle} aria-label={open ? 'Collapse navigation' : 'Open navigation'} aria-expanded={open} aria-controls="main-navigation"><Icon name="menu" /></button>
      </div>
      <div className="workspace-label">WORKSPACE <span>01</span></div>
      <nav id="main-navigation" aria-label="Main navigation" className="side-nav" inert={!open}>
        {links.map(link => link.page
          ? <a key={link.label} href={`#${link.page}`} className={`nav-link ${activePage === link.page ? 'active' : ''}`} aria-current={activePage === link.page ? 'page' : undefined} onClick={() => onNavigate(link.page!)}><Icon name={link.icon} /><span>{link.label}</span></a>
          : <button key={link.label} type="button" className="nav-link nav-link-disabled" disabled aria-disabled="true" title={`${link.label} is coming soon; unavailable in Phase 5`}>
            <Icon name={link.icon} /><span>{link.label}</span><span className="nav-soon">COMING SOON</span>
          </button>)}
      </nav>
      <div className="sidebar-bottom"><div className="sidebar-foot"><span className="mini-brand">P</span><span>Winter corridor exercise</span></div></div>
    </aside>
  </>
}
