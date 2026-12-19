import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { activityCategoryLabels, useActivityStore, type ActivityCategory, type ActivityEvent } from '../services/activityStore'
import { downloadActivityCsv } from '../services/reportExports'

const categories = Object.keys(activityCategoryLabels) as ActivityCategory[]
const localDate = (value: string) => { const date = new Date(value); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }

export function ActivityTimelinePage() {
  const { events, addEvent, clearEvents } = useActivityStore()
  const [category, setCategory] = useState<ActivityCategory | 'all'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<ActivityEvent | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const ordered = useMemo(() => [...events].sort((a, b) => b.timestamp.localeCompare(a.timestamp)), [events])
  const filtered = useMemo(() => ordered.filter(event => {
    const day = localDate(event.timestamp)
    const matchesCategory = category === 'all' || event.category === category
    const haystack = `${event.title} ${event.description} ${event.details ?? ''}`.toLowerCase()
    return matchesCategory && (!fromDate || day >= fromDate) && (!toDate || day <= toDate) && haystack.includes(search.trim().toLowerCase())
  }), [ordered, category, fromDate, toDate, search])

  function exportCsv() {
    const record = addEvent({ category: 'report-generation', title: 'Exported activity history as CSV', description: `Exported ${events.length} current session events.`, details: 'CSV export was generated in this browser session.' })
    downloadActivityCsv([record, ...ordered])
  }

  function clearHistory() {
    clearEvents()
    setSelected(null)
    setConfirmClear(false)
  }

  return <div className="activity-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">SESSION RECORD <span className="live-pip" /> LOCAL ONLY</div><h2>Activity Timeline</h2><p>Meaningful interactions recorded in this browser session, newest first.</p></div><span className="resource-exercise-badge"><Icon name="shield" size={14}/> DEMO / EXERCISE ONLY</span></header>
    <div className="activity-scope-banner"><Icon name="clock" size={15}/><span>{events.length} recorded {events.length === 1 ? 'event' : 'events'} · held in memory for this session only · nothing is persisted or shared</span></div>
    <section className="panel timeline-panel" aria-labelledby="timeline-heading">
      <div className="panel-heading timeline-header"><div><div className="eyebrow">EXERCISE ACTIONS</div><h3 id="timeline-heading">Timeline</h3></div><div className="timeline-actions"><button type="button" className="button-secondary timeline-export" onClick={exportCsv}><Icon name="arrow" size={14}/> Export CSV</button><button type="button" className="button-secondary timeline-clear" disabled={!events.length} onClick={() => setConfirmClear(true)}><Icon name="close" size={14}/> Clear history</button></div></div>
      <div className="timeline-filters"><label>Search events<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search title or description" /></label><label>Category<select value={category} onChange={event => setCategory(event.target.value as ActivityCategory | 'all')}><option value="all">All categories</option>{categories.map(value => <option key={value} value={value}>{activityCategoryLabels[value]}</option>)}</select></label><label>From date<input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} /></label><label>To date<input type="date" value={toDate} onChange={event => setToDate(event.target.value)} /></label><button type="button" className="timeline-reset-filters" onClick={() => { setSearch(''); setCategory('all'); setFromDate(''); setToDate('') }}>Reset filters</button></div>
      <div className="timeline-count-row"><span>{filtered.length} matching {filtered.length === 1 ? 'event' : 'events'}</span><span>Ordered newest to oldest</span></div>
      <div className="timeline-content">
        <div className="timeline-list" aria-label="Filtered activity events">
          {filtered.length ? filtered.map((event, index) => <button type="button" className={`timeline-event-row ${selected?.id === event.id ? 'selected' : ''}`} key={event.id} onClick={() => setSelected(event)} aria-pressed={selected?.id === event.id}><span className={`timeline-event-marker category-${event.category}`}><i/></span><span className="timeline-event-copy"><span className="timeline-event-meta"><b>{activityCategoryLabels[event.category]}</b><time dateTime={event.timestamp}>{new Date(event.timestamp).toLocaleString()}</time></span><strong>{event.title}</strong><span>{event.description}</span></span><Icon name="chevron" size={15}/></button>) : events.length ? <div className="timeline-filter-empty"><Icon name="search" size={18}/><b>No matching events</b><span>Try changing the filters or search terms.</span></div> : <div className="timeline-empty"><span><Icon name="activity" size={20}/></span><b>No activity recorded yet</b><p>As you inspect fixtures, select plans, or adjust Simulation Lab scenarios, meaningful actions will appear here.</p><small>Events are not a persistent audit log.</small></div>}
        </div>
        <aside className="timeline-detail" aria-live="polite" aria-label="Event details">{selected && events.some(event => event.id === selected.id) ? <><div className="eyebrow">EVENT DETAILS</div><h3>{selected.title}</h3><span className={`timeline-detail-category category-${selected.category}`}>{activityCategoryLabels[selected.category]}</span><div className="timeline-detail-field"><small>TIMESTAMP</small><time dateTime={selected.timestamp}>{new Date(selected.timestamp).toLocaleString()}</time></div><div className="timeline-detail-field"><small>EVENT ID</small><code>{selected.id}</code></div><div className="timeline-detail-field"><small>DESCRIPTION</small><p>{selected.description}</p></div>{selected.details && <div className="timeline-detail-field"><small>ADDITIONAL DETAILS</small><p>{selected.details}</p></div>}<small className="timeline-session-only">Current browser session only</small></> : <div className="timeline-detail-placeholder"><span><Icon name="activity" size={18}/></span><b>Select an event</b><p>Choose a timeline entry to inspect its timestamp and details.</p></div>}</aside>
      </div>
    </section>
    {confirmClear && <div className="confirmation-backdrop"><section className="panel confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-confirm-title"><span className="confirm-icon"><Icon name="alert" size={19}/></span><h3 id="clear-confirm-title">Clear session activity?</h3><p>This removes {events.length} event{events.length === 1 ? '' : 's'} from the current browser session. It does not change scenario fixtures or rescue plans.</p><div><button type="button" className="button-secondary" onClick={() => setConfirmClear(false)}>Cancel</button><button type="button" className="button-danger" onClick={clearHistory}>Clear activity</button></div></section></div>}
  </div>
}
