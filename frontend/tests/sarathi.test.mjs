import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { questions, runSarathi, caseUnavailable, SnapshotChanged } from '../src/services/sarathi.ts'

const archive = JSON.parse(readFileSync(new URL('../public/sarathi-reference.json', import.meta.url)))
const baseline = JSON.parse(readFileSync(new URL('../public/scenario.json', import.meta.url)))
const ref = id => archive.find(x => x.case === id)
const snapshot = {
  ...baseline, revision: 4, mode: 'EXERCISE',
  incident: { ...baseline.incident, status: 'ASSIGNED' },
  closed: ['J-S', 'K-I'],
  teams: ref('resources').evidence.teams,
  refuges: ref('resources').evidence.refuges,
  plan: ref('current-plan').evidence.priorPlan,
  audit: [],
}
const copy = x => structuredClone(x)
function api(options = {}) {
  const calls = []
  let reads = 0
  const adapter = {
    async getState() {
      calls.push('state')
      reads++
      return copy(reads === 2 && options.changed ? { ...snapshot, revision: 5 } : snapshot)
    },
    async getProposals() {
      calls.push('proposals')
      return copy({...ref('replacement').evidence, mode: 'EXERCISE', ...(options.wrongRevision ? {revision: 3} : {})})
    },
    async simulate(request) {
      calls.push(['simulate', copy(request)])
      const id = request.edits.close ? 'both-roads' : request.edits.openJ ? 'temporary-j' : request.edits.removeTeam ? 'remove-alpha' : 'eleven-people'
      return {...copy(ref(id).evidence), revision: 4}
    },
  }
  return {adapter,calls}
}
test('all ten reference cases have explicit deterministic offline provenance', () => {
  assert.equal(archive.length, questions.length)
  assert.deepEqual(new Set(archive.map(x => x.case)), new Set(questions.map(x => x.id)))
  archive.forEach(x => { assert.equal(x.source, 'DETERMINISTIC_OFFLINE'); assert.equal(x.ok,true) })
  assert.equal(ref('initial-plan').evidence.plans[0].minutes, 31)
  assert.equal(ref('replacement').evidence.plans[0].minutes, 35)
  assert.equal(ref('both-roads').evidence.covered, 0)
  assert.equal(ref('temporary-j').evidence.plans[0].minutes, 22)
})
test('all read-only cases use only state/proposals/simulation and preserve input', async () => {
  for (const q of questions) {
    const {adapter,calls} = api()
    const before = copy(snapshot)
    const result = await runSarathi(q.id, snapshot, adapter)
    assert.equal(result.source,'LIVE_DETERMINISTIC')
    assert.equal(result.revision,4)
    assert.equal(calls[0],'state')
    assert.equal(calls.at(-1),'state')
    assert.deepEqual(snapshot,before)
  }
})
test('counterfactuals are independent, exact edits and coverage', async () => {
  const {adapter,calls} = api()
  const first = await runSarathi('both-roads',snapshot,adapter)
  const second = await runSarathi('temporary-j',snapshot,adapter)
  assert.deepEqual(calls.filter(Array.isArray),[
    ['simulate',{revision:4,edits:{close:['J-I']}}],
    ['simulate',{revision:4,edits:{openJ:true}}],
  ])
  assert.equal(first.evidence.covered,0)
  assert.equal(first.evidence.plans.length,0)
  assert.equal(second.evidence.covered,5)
  assert.equal(second.evidence.plans[0].minutes,22)
})
test('rejects a stale displayed snapshot before computing', async () => {
  const {adapter,calls} = api()
  await assert.rejects(runSarathi('replacement',{...snapshot,revision:3},adapter),SnapshotChanged)
  assert.deepEqual(calls,['state'])
})
test('rejects a stale response and a concurrent operational mutation', async () => {
  await assert.rejects(runSarathi('replacement',snapshot,api({wrongRevision:true}).adapter),SnapshotChanged)
  await assert.rejects(runSarathi('temporary-j',snapshot,api({changed:true}).adapter),SnapshotChanged)
})
test('gates planning at reported state and avoids already closed edge', () => {
  assert.ok(caseUnavailable('temporary-j',{...snapshot,incident:{...snapshot.incident,status:'REPORTED'}}))
  assert.ok(caseUnavailable('both-roads',{...snapshot, closed:[...snapshot.closed,'J-I']}))
  assert.equal(caseUnavailable('incident',snapshot),null)
})
test('errors are not converted into fixture answers', async () => {
  const {adapter} = api()
  adapter.simulate = async () => { throw new Error('Unavailable') }
  await assert.rejects(runSarathi('temporary-j',snapshot,adapter), /Unavailable/)
})
