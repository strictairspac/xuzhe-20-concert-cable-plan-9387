export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

/** 同一批线盘。length 是本次装台开始时可裁的余长。 */
export type Reel = { id: string; name: string; batch: string; length: number; note?: string }

/** 一条线路确认领料后固定下来的盘号、米数和走线。 */
export type Pick = {
  lineId: string
  lineName: string
  attemptId: string
  at: string
  reelId: string
  meters: number
  routeMeters: number
  edges: string[]
  routeLabel: string
}

/** 一次批量确认。entries 是本批已写入的领料，中途中断后可据此恢复。 */
export type PickupAttempt = {
  id: string
  at: string
  lineIds: string[]
  entries: Pick[]
}

export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  reels: Reel[]
  picks: Pick[]
  attempts: PickupAttempt[]
  role: Role
}
