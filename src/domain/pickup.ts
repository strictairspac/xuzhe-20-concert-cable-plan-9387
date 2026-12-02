import type { Item, Parameters, Reel } from '../core/types'
import { allocateRoutes } from './route'
import type { Edge } from './route'

/** 一条线路沿途需要的线槽实长、两端余量和应从线盘裁下的总米数。 */
export type LineDemand = {
  lineId: string
  name: string
  from: string
  to: string
  /** 沿途线槽实长。 */
  routeMeters: number
  /** 两端余量。 */
  allowance: number
  /** 从线盘裁下的总米数 = 沿途实长 + 两端余量。 */
  required: number
  edges: Edge[]
  routeLabel: string
  routed: boolean
}

export type ReelCapacity = Reel & { capacity: number }

export type PlacedLine = LineDemand & { reelId: string }

export type BatchPlan = {
  /** 已配到线盘的线路，按线路优先级排列。 */
  lines: PlacedLine[]
  complete: boolean
  /** 无可用走线或余长不足、配不进任何线盘的线路。 */
  missing: LineDemand[]
  /** 按本方案裁剪后每盘剩余米数。 */
  capacityLeft: Record<string, number>
}

export function lineDemands(items: Item[], parameters: Parameters): LineDemand[] {
  const { edges, routes } = allocateRoutes(items, parameters)
  const allowance = Math.max(0, Number(parameters.allowance) || 0)
  const edgeById = new Map(edges.map(edge => [edge.id, edge]))
  return routes.map(route => {
    const pathEdges = route.edgeIds.map(id => edgeById.get(id)).filter((edge): edge is Edge => Boolean(edge))
    return {
      lineId: route.lineId,
      name: route.name,
      from: route.from,
      to: route.to,
      routeMeters: route.found ? route.meters : 0,
      allowance,
      required: route.found ? Math.round((route.meters + allowance) * 100) / 100 : 0,
      edges: pathEdges,
      routeLabel: route.found ? pathEdges.map(edge => edge.label).join(' → ') : '无可用走线',
      routed: route.found,
    }
  })
}

/** 按已确认领料扣减后的可用盘长。 */
export function availableCapacities(reels: Reel[], pickedMeters: Record<string, number>): ReelCapacity[] {
  return reels.map(reel => ({
    ...reel,
    capacity: Math.max(0, Math.round((reel.length - (pickedMeters[reel.id] ?? 0)) * 100) / 100),
  }))
}

/**
 * 在给定盘位余长内为线路配盘。
 * 先做精确回溯，能配齐全批时返回完整的走线 + 配盘方案；
 * 配不齐时退回贪心，给出尽量多的可领线路和仍缺盘位的线路。
 */
export function planReels(demands: LineDemand[], reels: ReelCapacity[]): BatchPlan {
  const usable = reels.filter(reel => reel.capacity > 0)
  const routable = demands.filter(demand => demand.routed && demand.required > 0)
  if (!routable.length) return { lines: [], complete: false, missing: [...demands], capacityLeft: capacityMap(usable, new Map()) }
  const exact = exactPacking(routable, usable)
  if (exact) {
    const assigned = (demand: LineDemand) => exact.has(demand.lineId)
    const missing = demands.filter(demand => !assigned(demand))
    const lines = demands.filter(assigned).map(demand => ({ ...demand, reelId: exact.get(demand.lineId)! }))
    return {
      lines,
      complete: missing.length === 0,
      missing,
      capacityLeft: capacityMap(usable, exact, routable.filter(assigned)),
    }
  }
  // 精确回溯超时或线盘确实不够时，用尽量多的配盘结果给出可领清单。
  const placement = greedyPacking(routable, usable)
  const lines: PlacedLine[] = []
  const missing: LineDemand[] = demands.filter(demand => !demand.routed).slice()
  for (const demand of demands) {
    const reelId = placement.get(demand.lineId)
    if (demand.routed && reelId) lines.push({ ...demand, reelId })
    else if (!missing.includes(demand)) missing.push(demand)
  }
  return {
    lines,
    complete: missing.length === 0 && lines.length === demands.length,
    missing,
    capacityLeft: capacityMap(usable, placement, routable),
  }
}

function capacityMap(reels: ReelCapacity[], placement: Map<string, string>, demands: LineDemand[] = []) {
  const used = new Map<string, number>()
  for (const demand of demands) {
    const reelId = placement.get(demand.lineId)
    if (reelId) used.set(reelId, (used.get(reelId) ?? 0) + demand.required)
  }
  const left: Record<string, number> = {}
  for (const reel of reels) left[reel.id] = Math.round((reel.capacity - (used.get(reel.id) ?? 0)) * 100) / 100
  return left
}

function exactPacking(demands: LineDemand[], reels: ReelCapacity[]) {
  const items = [...demands].sort((a, b) => b.required - a.required || a.lineId.localeCompare(b.lineId))
  const total = items.reduce((sum, item) => sum + item.required, 0)
  const supply = reels.reduce((sum, reel) => sum + reel.capacity, 0)
  if (total > supply + 1e-9) return undefined
  const left = reels.map(reel => reel.capacity)
  const remaining = items.map((item, index) => items.slice(index).reduce((sum, row) => sum + row.required, 0))
  const placement = new Map<string, string>()
  let nodes = 0
  const order = reels.map((reel, index) => ({ reel, index })).sort((a, b) => a.reel.capacity - b.reel.capacity)
  function place(index: number): boolean {
    if (index === items.length) return true
    if (++nodes > 250000) return false
    if (left.reduce((sum, value) => sum + value, 0) + 1e-9 < remaining[index]) return false
    const item = items[index]
    for (const { reel, index: slot } of order) {
      if (left[slot] + 1e-9 < item.required) continue
      left[slot] -= item.required
      placement.set(item.lineId, reel.id)
      if (place(index + 1)) return true
      placement.delete(item.lineId)
      left[slot] += item.required
      if (nodes > 250000) return false
    }
    return false
  }
  return place(0) ? placement : undefined
}

function greedyPacking(demands: LineDemand[], reels: ReelCapacity[]) {
  const left = new Map(reels.map(reel => [reel.id, reel.capacity]))
  const placement = new Map<string, string>()
  for (const demand of [...demands].sort((a, b) => b.required - a.required || a.lineId.localeCompare(b.lineId))) {
    const target = reels
      .filter(reel => (left.get(reel.id) ?? 0) + 1e-9 >= demand.required)
      .sort((a, b) => (left.get(a.id) ?? 0) - (left.get(b.id) ?? 0) || a.id.localeCompare(b.id))[0]
    if (!target) continue
    left.set(target.id, (left.get(target.id) ?? 0) - demand.required)
    placement.set(demand.lineId, target.id)
  }
  return placement
}

/** 把一次领料单的条目整理成待确认的配盘。 */
export function attemptEntries(plan: BatchPlan) {
  return plan.lines.map(line => ({
    lineId: line.lineId,
    lineName: line.name,
    reelId: line.reelId,
    meters: line.required,
    routeMeters: line.routeMeters,
    edges: line.edges.map(edge => edge.id),
    routeLabel: line.routeLabel,
  }))
}
