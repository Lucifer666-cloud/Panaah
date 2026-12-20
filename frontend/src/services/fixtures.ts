import type { FixtureBundle, FixtureCase, Scenario } from '../types'

export const fixtureCaseLabels = ['Baseline', 'Close K-I', 'Close both', 'Open refuge J after K-I closes', 'Remove Alpha', 'Eleven people']

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`)
  return response.json() as Promise<T>
}

export async function loadFixtures(): Promise<FixtureBundle> {
  const [scenario, cases] = await Promise.all([
    readJson<Scenario>('/scenario.json'),
    readJson<FixtureCase[]>('/cases.json'),
  ])
  return { scenario, cases }
}
