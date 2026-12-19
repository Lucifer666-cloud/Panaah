import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Sidebar } from '../components/Sidebar'
import { Topbar } from '../components/Topbar'
import type { PageId } from '../types'

export function ApplicationLayout({ refreshedAt, activePage, onNavigate, children }: { refreshedAt: Date; activePage: PageId; onNavigate: (page: PageId) => void; children: ReactNode }) {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches)
  const [navOpen, setNavOpen] = useState(() => !window.matchMedia('(max-width: 900px)').matches)
  const menuRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)')
    const resize = () => { setMobile(query.matches); setNavOpen(!query.matches) }
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [])
  function closeNav() {
    setNavOpen(false)
    menuRef.current?.focus()
  }
  useEffect(() => {
    if (!navOpen) return
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setNavOpen(false); menuRef.current?.focus() }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [navOpen])
  const pageTitle: Record<PageId, string> = { 'mission-control': 'Mission Control', incidents: 'Incidents', 'network-map': 'Network Map', 'rescue-teams': 'Rescue Teams', 'safe-havens': 'Safe Havens', 'rescue-operations': 'Rescue Operations', 'simulation-lab': 'Simulation Lab', 'activity-timeline': 'Activity Timeline', 'exercise-reports': 'Exercise Reports' }
  return <div className={`app-shell ${navOpen ? '' : 'nav-collapsed'}`}><Sidebar open={navOpen} mobile={mobile} onClose={closeNav} activePage={activePage} onNavigate={page => { onNavigate(page); if (mobile) closeNav() }} /><div className="main-shell"><Topbar refreshedAt={refreshedAt} pageTitle={pageTitle[activePage]} navOpen={navOpen} menuRef={menuRef} onMenu={() => setNavOpen(value => !value)} /><main id={activePage} className="page-content">{children}<footer className="page-footer"><span>© PANAAH · WINTER CORRIDOR EXERCISE</span><span><span className="footer-mark" aria-hidden="true">P</span> Exercise prototype · illustrative data only</span></footer></main></div></div>
}
