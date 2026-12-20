import type {
  ApprovedPlan, ExerciseIncident, ExerciseRefuge, ExerciseSnapshot, ExerciseTeam,
  PlanningResult, ProposalsResponse, Road, SimulationEdits, SimulationResponse, V2SimulationRequest,
} from '../types/v2'

export const questions = [
  { id: 'incident', label: 'What is the current exercise incident?', detail: 'Incident status and group size', group: 'Situation' },
  { id: 'resources', label: 'Which teams and refuge capacities are recorded?', detail: 'Available seats and places', group: 'Situation' },
  { id: 'network', label: 'Which roads are closed in this exercise?', detail: 'Recorded network disruptions', group: 'Situation' },
  { id: 'initial-plan', label: 'What is the fastest eligible initial proposal?', detail: 'Ranked rescue options', group: 'Planning' },
  { id: 'replacement', label: 'What is the fastest eligible replacement proposal?', detail: 'Evaluate the latest confirmed network', group: 'Planning' },
  { id: 'current-plan', label: 'Why does the previously approved plan need review?', detail: 'Plan status and affected roads', group: 'Planning' },
  { id: 'both-roads', label: 'What if J-I also closes?', detail: 'Isolate an additional road closure', group: 'What-if' },
  { id: 'temporary-j', label: 'What if a temporary refuge opens at J?', detail: 'Evaluate a hypothetical refuge', group: 'What-if' },
  { id: 'remove-alpha', label: 'What if Alpha is unavailable?', detail: 'Evaluate a reduced team roster', group: 'What-if' },
  { id: 'eleven-people', label: 'What if the group contains 11 people?', detail: 'Evaluate group capacity limits', group: 'What-if' },
] as const

export type CaseId = typeof questions[number]['id']
export type Source = 'LIVE_DETERMINISTIC' | 'DETERMINISTIC_OFFLINE'
type Planning = PlanningResult<'EXERCISE' | 'SIMULATION'>
type Evidence =
  | { tool: 'get_incident'; evidence: ExerciseIncident }
  | { tool: 'get_resources'; evidence: { teams: ExerciseTeam[]; refuges: ExerciseRefuge[] } }
  | { tool: 'get_network_status'; evidence: { edges: Road[]; closed: string[] } }
  | { tool: 'get_proposals' | 'simulate'; evidence: Planning }
  | { tool: 'explain_plan'; evidence: { priorPlan: ApprovedPlan | null; proposals: Planning | null } }

export type Answer = Evidence & {
  case: CaseId
  revision: number
  source: Source
  mode: 'EXERCISE'
  answer: string
  limitations: string
}

export interface ReadOnlyApi {
  getState(): Promise<ExerciseSnapshot>
  getProposals(): Promise<ProposalsResponse>
  simulate(request: V2SimulationRequest): Promise<SimulationResponse>
}

export class SnapshotChanged extends Error {}

const limitations = 'Synthetic schematic only; times exclude loading. No real road safety assessment, contact, dispatch or reservation. Human review required.'
const planningCases: readonly CaseId[] = ['initial-plan', 'replacement', 'both-roads', 'temporary-j', 'remove-alpha', 'eleven-people']

export function caseUnavailable(id: CaseId, snapshot: ExerciseSnapshot): string | null {
  if (planningCases.includes(id) && !['REVIEWED', 'ASSIGNED'].includes(snapshot.incident.status))
    return 'Review the incident before running proposals or simulations.'
  if (id === 'both-roads' && (!snapshot.edges.some(([a, b]) => a === 'J' && b === 'I') || snapshot.closed.includes('J-I')))
    return 'J-I is already closed or absent from this exercise.'
  return null
}

function ranked(result: Planning): string {
  const coverage = `${result.covered}/${result.people} modeled people covered.`
  const plan = result.plans[0]
  return plan
    ? `${coverage} Top proposal: ${plan.team} → ${plan.refuge}, ${plan.minutes} simulated minutes.`
    : `${coverage} No eligible plan; time N/A.`
}

function same(a: ExerciseSnapshot, b: ExerciseSnapshot): boolean {
  // The API returns the canonical snapshot fields and ordering. Fail closed
  // if the data changes, including a same-revision administrative reset.
  return a.mode === 'EXERCISE' && b.mode === 'EXERCISE' && JSON.stringify(a) === JSON.stringify(b)
}

function assertPlanning(value: Planning, revision: number, mode: Planning['mode']) {
  if (value.mode !== mode || value.revision !== revision || !Array.isArray(value.plans) || !Array.isArray(value.rejected))
    throw new SnapshotChanged('The response did not match the current exercise revision.')
}

const editsByCase: Partial<Record<CaseId, SimulationEdits>> = {
  'both-roads': { close: ['J-I'] },
  'temporary-j': { openJ: true },
  'remove-alpha': { removeTeam: 'Alpha' },
  'eleven-people': { people: 11 },
}

export async function runSarathi(id: CaseId, displayed: ExerciseSnapshot, api: ReadOnlyApi): Promise<Answer> {
  if (!questions.some(q => q.id === id)) throw new Error('Choose a supported question.')
  const snapshot = await api.getState()
  if (!same(snapshot, displayed)) throw new SnapshotChanged('The confirmed snapshot changed. Reconnect before running this question.')
  const reason = caseUnavailable(id, snapshot)
  if (reason) throw new Error(reason)

  let result: Evidence
  let answer: string
  const edits = editsByCase[id]
  if (edits) {
    const evidence = await api.simulate({ revision: snapshot.revision, edits })
    assertPlanning(evidence, snapshot.revision, 'SIMULATION')
    result = { tool: 'simulate', evidence }
    answer = ranked(evidence)
  } else if (id === 'initial-plan' || id === 'replacement') {
    const evidence = await api.getProposals()
    assertPlanning(evidence, snapshot.revision, 'EXERCISE')
    result = { tool: 'get_proposals', evidence }
    answer = ranked(evidence)
  } else if (id === 'incident') {
    result = { tool: 'get_incident', evidence: snapshot.incident }
    answer = `Incident ${snapshot.incident.id}: ${snapshot.incident.people} modeled people; status ${snapshot.incident.status}.`
  } else if (id === 'resources') {
    result = { tool: 'get_resources', evidence: { teams: snapshot.teams, refuges: snapshot.refuges } }
    answer = 'Team assignments and refuge capacities are shown below. Held places are reservations, not arrivals.'
  } else if (id === 'network') {
    result = { tool: 'get_network_status', evidence: { edges: snapshot.edges, closed: snapshot.closed } }
    answer = snapshot.closed.length ? `Recorded exercise closures: ${snapshot.closed.join(', ')}.` : 'No recorded exercise closures.'
  } else if (id === 'current-plan') {
    const priorPlan = snapshot.plan
    let proposals: ProposalsResponse | null = null
    if (['REVIEWED', 'ASSIGNED'].includes(snapshot.incident.status)) {
      proposals = await api.getProposals()
      assertPlanning(proposals, snapshot.revision, 'EXERCISE')
    }
    result = { tool: 'explain_plan', evidence: { priorPlan, proposals } }
    answer = priorPlan
      ? `Plan ${priorPlan.id}: ${priorPlan.status}.${priorPlan.invalidated_edges.length ? ` Affected roads: ${priorPlan.invalidated_edges.join(', ')}. Historical estimate: ${priorPlan.minutes} minutes, not a current recommendation.` : ''}`
      : 'No approved exercise plan.'
    if (proposals) answer += ' ' + ranked(proposals)
  } else {
    throw new Error('Choose a supported question.')
  }

  // Confirm the exercise stayed identical before publishing any answer.
  if (!same(snapshot, await api.getState())) throw new SnapshotChanged('The exercise changed while answering. Discard this result and reconnect.')
  return { ...result, case: id, revision: snapshot.revision, mode: 'EXERCISE', source: 'LIVE_DETERMINISTIC', answer, limitations }
}

// Reference data is intentionally distinct from live answers. No automatic fallback.
export async function loadReference(id: CaseId): Promise<Answer> {
  const response = await fetch('/sarathi-reference.json', { cache: 'no-store' })
  if (!response.ok) throw new Error('Recorded exercise evidence is unavailable.')
  const archive: unknown = await response.json()
  if (!Array.isArray(archive)) throw new Error('Invalid recorded exercise evidence.')
  const record = archive.find(item => item?.case === id)
  if (!record || record.source !== 'DETERMINISTIC_OFFLINE' || record.mode !== 'EXERCISE' || record.ok !== true)
    throw new Error('No verified reference result for this question.')
  return record as Answer
}
