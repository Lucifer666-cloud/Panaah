import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export interface ResourceRecord {
  id: string
  name: string
  type: string
  summary: string
  icon: IconName
}

export function ResourcePageLayout({ eyebrow, title, description, records, selectedId, onSelect, children }: {
  eyebrow: string
  title: string
  description: string
  records: ResourceRecord[]
  selectedId: string
  onSelect: (id: string) => void
  children: ReactNode
}) {
  return <div className="resource-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">{eyebrow} <span className="live-pip" /> LOCAL FIXTURE MODE</div><h2>{title}</h2><p>{description}</p></div><span className="resource-exercise-badge"><Icon name="shield" size={14} /> DEMO / EXERCISE ONLY</span></header>
    <div className="resource-page-grid">
      <section className="panel resource-list-panel" aria-labelledby="resource-list-heading"><div className="panel-heading"><div><div className="eyebrow">SCENARIO RECORDS</div><h3 id="resource-list-heading">Fixture list</h3></div><span className="resource-count">{records.length}</span></div><div className="resource-record-list">{records.map(record => <button type="button" key={record.id} className={`resource-record ${selectedId === record.id ? 'selected' : ''}`} aria-pressed={selectedId === record.id} onClick={() => onSelect(record.id)}><span className={`resource-record-icon kind-${record.type.toLowerCase().replaceAll(' ', '-')}`}><Icon name={record.icon} size={16} /></span><span className="resource-record-copy"><b>{record.name}</b><small>{record.summary}</small></span><span className="resource-type-tag">{record.type}</span></button>)}</div><div className="resource-list-foot">Records shown are limited to supplied exercise fixtures.</div></section>
      <section className="panel resource-detail-panel" aria-live="polite">{children}</section>
    </div>
  </div>
}

export function ResourceField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="resource-field"><span>{label}</span><div>{children}</div></div>
}

export function NotSpecified() { return <span className="not-specified">Not specified in exercise data</span> }

export function ExerciseNotice({ children = 'Demo / exercise only · No real-world emergency response or dispatch.' }: { children?: ReactNode }) {
  return <div className="resource-exercise-note"><Icon name="shield" size={14} /><span>{children}</span></div>
}
