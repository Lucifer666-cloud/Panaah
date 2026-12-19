import type { FixtureCase, SimulationInput, SimulationResult } from '../types'

const apiBase = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')

// Fixture-first service boundary; configure VITE_API_BASE only when the real API is ready.
export async function runSimulation(input: SimulationInput, fixture: FixtureCase): Promise<SimulationResult> {
  if (!apiBase) return fixture.output
  const response = await fetch(`${apiBase}/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!response.ok) throw new Error(`Simulation request failed (${response.status})`)
  return response.json() as Promise<SimulationResult>
}

export const dataSource = apiBase ? 'API' : 'LOCAL FIXTURES'
