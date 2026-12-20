import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type ActivityCategory =
  | 'navigation'
  | 'incident-inspection'
  | 'node-selection'
  | 'road-selection'
  | 'road-state-change'
  | 'rescue-plan-selection'
  | 'scenario-selection'
  | 'simulation-execution'
  | 'scenario-comparison'
  | 'report-generation'
  | 'team-inspection'
  | 'safe-haven-inspection'

export interface ActivityEvent {
  id: string
  timestamp: string
  category: ActivityCategory
  title: string
  description: string
  details?: string
}

export type NewActivityEvent = Omit<ActivityEvent, 'id' | 'timestamp'> & { timestamp?: string }

interface ActivityStoreValue {
  events: ActivityEvent[]
  addEvent: (event: NewActivityEvent) => ActivityEvent
  getEvents: () => ActivityEvent[]
  clearEvents: () => void
}

const ActivityStoreContext = createContext<ActivityStoreValue | null>(null)

function createId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `activity-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function ActivityStoreProvider({ children }: { children: ReactNode }) {
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const addEvent = useCallback((event: NewActivityEvent) => {
    const record: ActivityEvent = { ...event, id: createId(), timestamp: event.timestamp ?? new Date().toISOString() }
    setEvents(current => [record, ...current].sort((a, b) => b.timestamp.localeCompare(a.timestamp)))
    return record
  }, [])
  const getEvents = useCallback(() => events, [events])
  const clearEvents = useCallback(() => setEvents([]), [])
  const value = useMemo(() => ({ events, addEvent, getEvents, clearEvents }), [events, addEvent, getEvents, clearEvents])
  return <ActivityStoreContext.Provider value={value}>{children}</ActivityStoreContext.Provider>
}

export function useActivityStore() {
  const context = useContext(ActivityStoreContext)
  if (!context) throw new Error('useActivityStore must be used within ActivityStoreProvider')
  return context
}

export const activityCategoryLabels: Record<ActivityCategory, string> = {
  navigation: 'Navigation',
  'incident-inspection': 'Incident inspection',
  'node-selection': 'Node selection',
  'road-selection': 'Road selection',
  'road-state-change': 'Road state change',
  'rescue-plan-selection': 'Rescue plan selection',
  'scenario-selection': 'Scenario selection',
  'simulation-execution': 'Simulation execution',
  'scenario-comparison': 'Scenario comparison',
  'report-generation': 'Report generation',
  'team-inspection': 'Team inspection',
  'safe-haven-inspection': 'Safe haven inspection',
}
