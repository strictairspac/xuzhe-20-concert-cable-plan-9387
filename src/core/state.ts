import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { availableCapacities, lineDemands, planReels } from '../domain/pickup'
import { seedReels } from '../domain/reels'
import {
  deriveLedger, readAttempts, readMain, removeAttempt, writeAttempt, writeMain,
} from './storage'
import type { MainState } from './storage'
import { pickedMetersByReel } from './pickmeters'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, Pick, PickupAttempt, Role, Reel, State } from './types'

function freshMain(): MainState {
  return { items: structuredClone(seedRecords), runs: [], handoffs: [], reels: structuredClone(seedReels), role: 'operator' }
}

function loadedMain(): MainState {
  const stored = readMain()
  if (!stored) return freshMain()
  if (!stored.reels.length) stored.reels = structuredClone(seedReels)
  return stored
}

export type PickupResume = {
  attemptId: string
  lineIds: string[]
  picks: Pick[]
  remaining: string[]
  at: string
}

export type PickupEntry = Omit<Pick, 'attemptId' | 'at'>

export function createWorkspace() {
  let current: State = { ...loadedMain(), picks: [], attempts: [] }
  const listeners = new Set<() => void>()

  function publish(next: Partial<State>) {
    current = { ...current, ...next }
    for (const listener of listeners) listener()
  }

  function ledger(reels: Reel[] = current.reels) {
    return deriveLedger(readAttempts(), reels)
  }

  /** 重新读取批次台账，刷新页面、切换标签页或重试之后都用同一份推导规则。 */
  function sync() {
    publish({ picks: ledger().picks, attempts: readAttempts() })
  }

  function commit(update: Partial<MainState>) {
    const next: MainState = { ...mainOf(current), ...update }
    const error = writeMain(next)
    if (!error) publish(update)
    return error
  }

  const start = ledger()
  current = { ...current, picks: start.picks, attempts: readAttempts() }

  const api = {
    state: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener)
      if (listeners.size === 1) window.addEventListener('storage', sync)
      return () => {
        listeners.delete(listener)
        if (!listeners.size) window.removeEventListener('storage', sync)
      }
    },
    sync,
    role(role: Role) {
      const error = commit({ role })
      if (!error) sync()
      return error
    },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ items: current.items.filter(item => item.id !== id) })
    },
    saveReel(source: Reel) {
      if (current.role !== 'operator') return '当前身份仅可调整线盘。'
      const reel = { ...source, name: source.name.trim(), batch: source.batch.trim() }
      if (!reel.name || !reel.batch) return '请填写线盘名称和批次。'
      if (!Number.isFinite(reel.length) || reel.length < 0) return '线盘余长需要填写有效数值。'
      const exists = current.reels.some(item => item.id === reel.id)
      const error = commit({ reels: exists ? current.reels.map(item => item.id === reel.id ? reel : item) : [...current.reels, reel] })
      if (!error) sync()
      return error
    },
    removeReel(id: string) {
      if (current.role !== 'operator') return '当前身份仅可调整线盘。'
      if (current.picks.some(pick => pick.reelId === id)) return '该线盘已有线路领料，不能删除。'
      return commit({ reels: current.reels.filter(reel => reel.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario, current.reels, current.picks)
        return commit({ runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ handoffs })
    },
    /** 配齐全批的走线 + 配盘方案。已领线路固定，只重排尚未领料的线路。 */
    plan(parameters: Parameters, selected: string[]) {
      const items = current.items.filter(item => selected.includes(item.id))
      return planFor(items, parameters, current.reels, current.picks)
    },
    /**
     * 确认一批领料。已领线路固定跳过，未领线路按当前配盘写入。
     * 写入前重新读取批次台账核对余长：两批同时提交时，盘上只够一批就只认先到的一批。
     * 重试同一批次不会重复扣减，因为该线路已经在批次记录里。
     */
    confirmPickup(attemptId: string, entries: PickupEntry[], lineIds: string[], at = new Date().toISOString()) {
      if (current.role === 'reader') return '访客仅可查看，不能确认领料。'
      const attempts = readAttempts()
      const recorded = attempts.find(row => row.id === attemptId)
      if (recorded) {
        const remaining = recorded.lineIds.filter(lineId => !recorded.entries.some(entry => entry.lineId === lineId))
        if (!remaining.length) {
          sync()
          return ''
        }
      }
      // 同一批次里的已领线路直接沿用批次记录里的盘号和米数，换了新盘也不重扣。
      const settled = recorded ? recorded.entries : []
      const fixed = new Set(settled.map(pick => pick.lineId))
      const fresh = entries.filter(entry => !fixed.has(entry.lineId))
      if (!fresh.length && !settled.length) return '没有可确认的领料。'
      if (!fresh.length) {
        sync()
        return '这批线路已全部领料，盘号和米数保持不变。'
      }
      // 试算时把本批当作一份完整批次排到已有批次后面，和读取时的推导规则保持一致。
      // 用户确认时已在页面上按真实确认时间 + 批次号定序，这里用同一时刻排序。
      const stamp = at
      const trial: PickupAttempt = {
        id: attemptId,
        at: recorded?.at ?? stamp,
        lineIds,
        entries: [...settled, ...fresh.map(entry => ({ ...entry, attemptId, at: stamp }))],
      }
      const preview = deriveLedger([...attempts, trial], current.reels)
      if (preview.rejected.has(attemptId)) {
        sync()
        return '线盘余长只够一批，本批未扣减。请换盘或刷新后重试。'
      }
      // 同一批次此前已落盘的条目保留原盘号和米数，只把未领的补进批次记录。
      if (recorded) {
        const kept = recorded.entries.filter(entry => !preview.rejected.has(attemptId))
        trial.entries = [...kept, ...trial.entries.filter(entry => !kept.some(old => old.lineId === entry.lineId))]
      }
      const error = writeAttempt(trial)
      if (error) return error
      const after = ledger()
      const lost = fresh.filter(entry => !after.picks.some(pick => pick.lineId === entry.lineId && pick.attemptId === attemptId))
      publish({ picks: after.picks, attempts: readAttempts(), reels: readLatestReels(current.reels) })
      return lost.length ? '线盘余长只够一批，' + lost.map(pick => pick.lineId).join('、') + ' 的领料未生效。' : ''
    },
    /** 恢复中断的批次：已领线路保持原盘号和米数，只列出还要补领的。 */
    resume(attemptId: string): PickupResume | undefined {
      sync()
      const attempt = current.attempts.find(row => row.id === attemptId)
      if (!attempt) return undefined
      const byLine = new Map(current.picks.map(pick => [pick.lineId, pick]))
      return {
        attemptId,
        lineIds: attempt.lineIds,
        picks: attempt.lineIds.flatMap(lineId => byLine.get(lineId) ? [byLine.get(lineId)!] : []),
        remaining: attempt.lineIds.filter(lineId => !byLine.has(lineId)),
        at: attempt.at,
      }
    },
    /** 撤销整批领料，仅限录入员。 */
    undoAttempt(attemptId: string) {
      if (current.role !== 'operator') return '当前身份仅可调整领料。'
      removeAttempt(attemptId)
      const after = ledger()
      publish({ picks: after.picks, attempts: readAttempts(), reels: readLatestReels(current.reels) })
      return ''
    },
    picked: () => current.picks,
  }
  return api
}

export function planFor(items: Item[], parameters: Parameters, reels: Reel[], picks: Pick[]) {
  const demands = lineDemands(items, parameters)
  const fixed = new Set(picks.map(pick => pick.lineId))
  const capacities = availableCapacities(reels, pickedMetersByReel(picks))
  return planReels(demands.filter(demand => !fixed.has(demand.lineId)), capacities)
}

/** 另一个标签页补盘或改盘号后，本页也按最新余长核对。 */
export function readLatestReels(fallback: Reel[]) {
  const latest = readMain()
  if (latest && Array.isArray(latest.reels) && latest.reels.length) return latest.reels
  return fallback
}

function mainOf(state: State): MainState {
  return { items: state.items, runs: state.runs, handoffs: state.handoffs, reels: state.reels, role: state.role }
}

export const workspace = createWorkspace()
