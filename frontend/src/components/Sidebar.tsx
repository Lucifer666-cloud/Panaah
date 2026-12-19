import type { IconName } from './Icon'
import { Icon } from './Icon'
import type { PageId } from '../types'

const links: { label: string; icon: IconName; page?: PageId }[] = [
  { label: 'Mission Control', icon: 'grid', page: 'mission-control' },
  { label: 'Incidents', icon: 'alert', page: 'incidents' },
  { label: 'Network Map', icon: 'map', page: 'network-map' },
  { label: 'Rescue Teams', icon: 'team', page: 'rescue-teams' },
  { label: 'Safe Havens', icon: 'home', page: 'safe-havens' },
  { label: 'Rescue Operations', icon: 'activity', page: 'rescue-operations' },
  { label: 'Simulation Lab', icon: 'flask', page: 'simulation-lab' },
  { label: 'Activity Timeline', icon: 'activity', page: 'activity-timeline' },
  { label: 'Exercise Reports', icon: 'grid', page: 'exercise-reports' },
]

export function Sidebar({ open, mobile, onClose, activePage, onNavigate }: { open: boolean; mobile: boolean; onClose: () => void; activePage: PageId; onNavigate: (page: PageId) => void }) {
  return <>
    <button type="button" className={`sidebar-scrim ${open && mobile ? 'visible' : ''}`} aria-label="Close navigation" tabIndex={-1} onClick={onClose} />
    <aside id="main-sidebar" inert={!open} className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand"><span className="brand-mark"><Icon name="shield" size={23} /></span><span><b>panaah</b><small>WINTER RESPONSE</small></span><button type="button" className="icon-button sidebar-close" onClick={onClose} aria-label="Close navigation"><Icon name="close" /></button></div>
      <div className="workspace-label">WORKSPACE <span>01</span></div>
      <nav aria-label="Main navigation" className="side-nav">
        {links.map(link => link.page
          ? <a key={link.label} href={`#${link.page}`} className={`nav-link ${activePage === link.page ? 'active' : ''}`} aria-current={activePage === link.page ? 'page' : undefined} onClick={() => { onNavigate(link.page!); onClose() }}><Icon name={link.icon} /><span>{link.label}</span></a>
          : <button key={link.label} type="button" className="nav-link nav-link-disabled" disabled aria-disabled="true" title={`${link.label} is coming soon; unavailable in Phase 5`}>
            <Icon name={link.icon} /><span>{link.label}</span><span className="nav-soon">COMING SOON</span>
          </button>)}
      </nav>
      <div className="sidebar-bottom"><div className="exercise-card"><span className="exercise-icon"><Icon name="shield" size={16} /></span><div><b>DEMO / EXERCISE ONLY</b><p>Fictional scenario data</p></div><span className="pulse-dot" /></div><div className="sidebar-foot"><span className="mini-brand">P</span><span>Winter corridor exercise</span><span className="revision">v1</span></div></div>
    </aside>
  </>
}
