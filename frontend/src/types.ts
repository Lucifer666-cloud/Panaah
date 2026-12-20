export interface Scenario {
  revision: number
  mode: string
  incident: { id: string; node: string; people: number }
  teams: { id: string; node: string; seats: number }[]
  refuges: { id: string; node: string; free: number }[]
  edges: [string, string, number][]
  closed: string[]
}

export interface SimulationInput {
  close?: string[]
  people?: number
  removeTeam?: string
  openJ?: boolean
}

export interface Plan {
  team: string
  refuge: string
  minutes: number
  path: string[]
}

export interface RejectedPlan {
  team: string
  refuge: string
  reason: string
}

export interface SimulationResult {
  mode: string
  revision: number
  closed: string[]
  people: number
  covered: number
  plans: Plan[]
  rejected: RejectedPlan[]
}

export interface FixtureCase {
  input: SimulationInput
  output: SimulationResult
}

export interface FixtureBundle {
  scenario: Scenario
  cases: FixtureCase[]
}

export type PageId = 'mission-control' | 'incidents' | 'network-map' | 'rescue-teams' | 'safe-havens' | 'rescue-operations' | 'simulation-lab' | 'activity-timeline' | 'exercise-reports' | 'sarathi'

export interface MapPagePreset {
  token: number
  focusNode?: string
  caseIndex: number
  planIndex: number
}
