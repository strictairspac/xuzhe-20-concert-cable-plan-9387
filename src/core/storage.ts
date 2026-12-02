import { meta } from './workspace'
import type { Pick, PickupAttempt, Reel } from './types'

const mainKey = meta.slug + ':workspace:v2'
const attemptPrefix = meta.slug + ':pickup:v2:attempt:'

export type MainState = {
  items: import('./types').Item[]
  runs: import('./types').Snapshot[]
  handoffs: import('./types').Handoff[]
  reels: Reel[]
  role: import('./types').Role
}

export function readMain(): MainState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(mainKey) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    if (!Array.isArray(data.reels)) data.reels = []
    return data as MainState
  } catch {
    return undefined
  }
}

export function writeMain(state: MainState) {
  try {
    localStorage.setItem(mainKey, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}

/**
 * 每批领料是一份完整记录，包含要处理的线路和已经写入的条目。
 * 单条 localStorage 写入是原子的，恢复时靠记录本身判断哪条已领。
 */
export function readAttempts(): PickupAttempt[] {
  const found: PickupAttempt[] = []
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const name = localStorage.key(index)
      if (!name?.startsWith(attemptPrefix)) continue
      try {
        const value = JSON.parse(localStorage.getItem(name) ?? 'null')
        if (!value || typeof value.id !== 'string' || !Array.isArray(value.lineIds)) continue
        if (!Array.isArray(value.entries)) value.entries = []
        found.push(value as PickupAttempt)
      } catch {
        // 跳过损坏的批次记录，其他批次仍可恢复。
      }
    }
  } catch {
    return []
  }
  return found.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
}

export function removeAttempt(id: string) {
  try {
    localStorage.removeItem(attemptPrefix + id)
  } catch {
    // 存储不可用时保留内存状态即可。
  }
}

export function writeAttempt(attempt: PickupAttempt) {
  try {
    localStorage.setItem(attemptPrefix + attempt.id, JSON.stringify(attempt))
    return ''
  } catch {
    return '浏览器无法保存本次领料批次。'
  }
}

/**
 * 从批次记录推导当前领料台账。
 * 按批次提交时间先到先得：两批同时提交、盘余长只够一批时，后到的一批整批不生效。
 * 同一线路总是保留最早确认的盘号和米数。
 */
export function deriveLedger(attempts: PickupAttempt[], reels: Reel[]) {
  const capacity = new Map(reels.map(reel => [reel.id, reel.length]))
  const ordered = [...attempts]
    .filter(attempt => attempt.entries.length > 0)
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
  const used = new Map<string, number>()
  const pickedByLine = new Map<string, Pick>()
  const accepted = new Set<string>()
  const rejected = new Set<string>()
  for (const attempt of ordered) {
    const need = new Map<string, number>()
    for (const entry of attempt.entries) {
      if (pickedByLine.has(entry.lineId)) continue
      need.set(entry.reelId, Math.round(((need.get(entry.reelId) ?? 0) + entry.meters) * 100) / 100)
    }
    const fits = [...need].every(([reelId, meters]) => (used.get(reelId) ?? 0) + meters <= (capacity.get(reelId) ?? 0) + 1e-9)
    if (!fits) {
      rejected.add(attempt.id)
      continue
    }
    accepted.add(attempt.id)
    for (const [reelId, meters] of need) used.set(reelId, Math.round(((used.get(reelId) ?? 0) + meters) * 100) / 100)
    for (const entry of attempt.entries) {
      if (!pickedByLine.has(entry.lineId)) pickedByLine.set(entry.lineId, entry)
    }
  }
  const picks = [...pickedByLine.values()].sort((a, b) => a.lineId.localeCompare(b.lineId))
  return { picks, accepted, rejected, used }
}

export type Ledger = ReturnType<typeof deriveLedger>
