import { activityCategoryLabels, type ActivityEvent } from './activityStore'
import type { FixtureCase, Plan, Scenario } from '../types'
import { fixtureCaseLabels } from './fixtures'

function csvCell(value: string) { return `"${value.replaceAll('"', '""')}"` }

export function downloadActivityCsv(events: ActivityEvent[]) {
  const rows = [
    ['event_id', 'timestamp', 'category', 'description'],
    ...events.map(event => [event.id, event.timestamp, activityCategoryLabels[event.category], event.description]),
  ]
  const csv = `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `panaah-activity-${new Date().toISOString().slice(0, 10)}.csv`)
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type PdfLine = { text: string; kind: 'title' | 'section' | 'body' | 'muted' | 'blank' }
type ReportData = { scenario: Scenario; cases: FixtureCase[]; selectedCaseIndex: number; selectedPlan: Plan | null; events: ActivityEvent[]; generatedAt: string }

function ascii(value: string) {
  return value.replaceAll('→', ' -> ').replaceAll('—', '-').replaceAll('–', '-').replaceAll('·', '|').replaceAll('Δ', 'Delta').replaceAll('≥', '>=').replaceAll('≤', '<=').replaceAll('’', "'").replaceAll('“', '"').replaceAll('”', '"').replace(/[^\x20-\x7E]/g, '')
}

function escapePdf(value: string) { return ascii(value).replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)') }

export function wrapPdfText(value: string, limit = 91) {
  const words = ascii(value).split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    if (!word) continue
    if (line && `${line} ${word}`.length > limit) { lines.push(line); line = word }
    else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

function makeReportLines(data: ReportData): PdfLine[] {
  const selected = data.cases[data.selectedCaseIndex]
  const result = selected?.output
  const baseline = data.cases[0]?.output
  const lines: PdfLine[] = [
    { text: 'PANAAH EXERCISE REPORT', kind: 'title' },
    { text: 'DEMO / EXERCISE ONLY | Fictional fixture data | Not for operational use', kind: 'muted' },
    { text: `Generated: ${new Date(data.generatedAt).toLocaleString()}`, kind: 'body' },
    { text: '', kind: 'blank' },
    { text: 'EXERCISE OVERVIEW', kind: 'section' },
    { text: 'Exercise name: Not supplied in scenario.json', kind: 'body' },
    { text: `Scenario revision: R${data.scenario.revision} | Mode: ${data.scenario.mode}`, kind: 'body' },
    { text: `Selected supplied case: ${fixtureCaseLabels[data.selectedCaseIndex] ?? `Case ${data.selectedCaseIndex + 1}`}`, kind: 'body' },
    { text: `Roads closed in selected case: ${result?.closed.join(', ') ?? 'N/A'}`, kind: 'body' },
    { text: `Recorded activities in this browser session: ${data.events.length}`, kind: 'body' },
    { text: '', kind: 'blank' },
    { text: 'SELECTED RESCUE PERFORMANCE', kind: 'section' },
    { text: `Feasibility: ${result?.plans.length ? 'Feasible fixture proposal exists' : 'No feasible fixture plan'}`, kind: 'body' },
    { text: `Planning coverage: ${result ? `${result.covered} of ${result.people}` : 'N/A'}`, kind: 'body' },
    { text: `Selected team: ${data.selectedPlan?.team ?? 'N/A'}`, kind: 'body' },
    { text: `Selected destination: ${data.selectedPlan?.refuge ?? 'N/A'}`, kind: 'body' },
    { text: `Selected proposal: ${data.selectedPlan ? `${data.selectedPlan.team} -> ${data.selectedPlan.refuge}` : 'N/A'}`, kind: 'body' },
    { text: `Selected plan duration: ${data.selectedPlan ? `${data.selectedPlan.minutes} simulated minutes` : 'N/A'}`, kind: 'body' },
    { text: `Ordered route: ${data.selectedPlan?.path.join(' -> ') ?? 'N/A'}`, kind: 'body' },
    { text: '', kind: 'blank' },
    { text: 'SUPPLIED SCENARIO COMPARISON', kind: 'section' },
    { text: 'Case | Coverage | Feasibility | Fastest fixture plan | Difference vs baseline', kind: 'muted' },
  ]
  data.cases.forEach((item, index) => {
    const fastest = item.output.plans.length ? Math.min(...item.output.plans.map(plan => plan.minutes)) : null
    const baselineFastest = baseline?.plans.length ? Math.min(...baseline.plans.map(plan => plan.minutes)) : null
    const delta = fastest !== null && baselineFastest !== null ? `${fastest - baselineFastest >= 0 ? '+' : ''}${fastest - baselineFastest} min` : 'N/A'
    const label = ['Baseline', 'Close K-I', 'Close both', 'Open refuge J after K-I closes', 'Remove Alpha', 'Eleven people'][index] ?? `Case ${index + 1}`
    lines.push({ text: `${label} | ${item.output.covered}/${item.output.people} | ${item.output.plans.length ? 'Feasible' : 'No feasible plan'} | ${fastest === null ? 'N/A' : `${fastest} min`} | ${delta}`, kind: 'body' })
  })
  lines.push({ text: '', kind: 'blank' }, { text: 'ACTIVITY BY CATEGORY', kind: 'section' })
  const counts = new Map<string, number>()
  data.events.forEach(event => counts.set(event.category, (counts.get(event.category) ?? 0) + 1))
  if (!counts.size) lines.push({ text: 'No activities recorded in this browser session.', kind: 'muted' })
  else counts.forEach((count, category) => lines.push({ text: `${activityCategoryLabels[category as keyof typeof activityCategoryLabels]}: ${count}`, kind: 'body' }))
  lines.push({ text: '', kind: 'blank' }, { text: 'SESSION ACTIVITY (NEWEST FIRST)', kind: 'section' })
  if (!data.events.length) lines.push({ text: 'No activities recorded in this browser session.', kind: 'muted' })
  else data.events.forEach(event => {
    lines.push({ text: `${new Date(event.timestamp).toLocaleString()} | ${activityCategoryLabels[event.category]}`, kind: 'muted' })
    lines.push({ text: event.title, kind: 'body' })
    lines.push({ text: event.description, kind: 'body' })
    if (event.details) lines.push({ text: event.details, kind: 'muted' })
  })
  lines.push({ text: '', kind: 'blank' }, { text: 'This report summarizes supplied fixture responses and local browser-session actions. It is not a live or persistent operational audit.', kind: 'muted' })
  return lines.flatMap(line => line.kind === 'blank' ? [line] : wrapPdfText(line.text).map(text => ({ ...line, text })))
}

export function buildPdf(lines: PdfLine[]) {
  const pages: PdfLine[][] = []
  let page: PdfLine[] = []
  let height = 0
  for (const line of lines) {
    const cost = line.kind === 'title' ? 25 : line.kind === 'section' ? 19 : line.kind === 'blank' ? 8 : 13
    if (height + cost > 670) { pages.push(page); page = []; height = 0 }
    page.push(line); height += cost
  }
  if (page.length) pages.push(page)
  const objects: string[] = []
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'
  const pageRefs: number[] = []
  pages.forEach((pageLines, index) => {
    const pageId = 5 + index * 2
    const streamId = pageId + 1
    pageRefs.push(pageId)
    let y = 742
    let stream = '0.055 0.105 0.16 rg 0 770 612 22 re f\nBT /F2 9 Tf 48 778 Td (PANAAH | DEMO / EXERCISE ONLY) Tj ET\n0.22 0.76 0.72 RG 48 760 m 564 760 l S\n'
    for (const line of pageLines) {
      if (line.kind === 'blank') { y -= 8; continue }
      const size = line.kind === 'title' ? 17 : line.kind === 'section' ? 10 : 8.5
      const font = line.kind === 'title' || line.kind === 'section' ? 'F2' : 'F1'
      const color = line.kind === 'title' ? '0.08 0.17 0.24' : line.kind === 'section' ? '0.05 0.48 0.48' : line.kind === 'muted' ? '0.34 0.42 0.48' : '0.12 0.17 0.2'
      stream += `${color} rg BT /${font} ${size} Tf 48 ${y} Td (${escapePdf(line.text)}) Tj ET\n`
      y -= line.kind === 'title' ? 24 : line.kind === 'section' ? 18 : 13
    }
    stream += `0.35 0.42 0.47 rg BT /F1 7 Tf 48 28 Td (Page ${index + 1} of ${pages.length} | Local session only) Tj ET\n`
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`
    objects[streamId] = `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
  })
  objects[2] = `<< /Type /Pages /Kids [${pageRefs.map(id => `${id} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Blob([pdf], { type: 'application/pdf' })
}

export function downloadExercisePdf(data: ReportData) {
  downloadBlob(buildPdf(makeReportLines(data)), `panaah-exercise-report-${new Date(data.generatedAt).toISOString().slice(0, 10)}.pdf`)
}
