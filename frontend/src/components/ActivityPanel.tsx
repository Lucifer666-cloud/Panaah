import { Icon } from './Icon'
import { activityCategoryLabels, type ActivityEvent } from '../services/activityStore'

export function ActivityPanel({ events }: { events: ActivityEvent[] }) {
  return <section className="panel activity-panel" aria-labelledby="activity-heading">
    <div className="panel-heading"><div><div className="eyebrow">THIS SESSION</div><h2 id="activity-heading">Activity</h2></div><span className="session-tag">LOCAL SESSION</span></div>
    {events.length === 0 ? <div className="activity-empty"><span className="empty-icon"><Icon name="activity" size={19} /></span><b>No activity yet</b><p>Local exercise actions will appear here during this session.</p><small>Nothing is saved or shared.</small></div> : <div className="activity-list">{events.slice(0, 5).map(event => <div className="activity-event" key={event.id}><span className="event-dot" /><div><b>{event.title}</b><p>{event.description}</p><small>{activityCategoryLabels[event.category]} · {new Date(event.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · browser session only</small></div></div>)}</div>}
  </section>
}
