import { allocateRoutes } from './route'
import { availableCapacities, lineDemands, planReels } from './pickup'
import type { Pick, Reel } from '../core/types'
import { pickedMetersByReel } from '../core/pickmeters'
import type { Finding, Item, Parameters, Result } from '../core/types'

export function evaluate(items: Item[], parameters: Parameters, reels: Reel[] = [], picks: Pick[] = []): Result {
  const pickedMeters = pickedMetersByReel(picks)
  const { edges, routes } = allocateRoutes(items, parameters)
  const demands = lineDemands(items, parameters)
  const capacities = availableCapacities(reels, pickedMeters)
  // 已领线路的盘号和米数固定，不参与重排；只给未领的线路找齐全批余长。
  const fixed = new Set(picks.map(pick => pick.lineId))
  const plan = planReels(demands.filter(demand => !fixed.has(demand.lineId)), capacities)
  const pickedRoute = new Map(picks.map(pick => [pick.lineId, pick]))
  const occupation = new Map<string, number>()
  for (const route of routes) {
    if (!route.found) continue
    for (const id of route.edgeIds) occupation.set(id, (occupation.get(id) ?? 0) + 1)
  }
  const count = plan.lines.length + picks.filter(pick => demands.some(demand => demand.lineId === pick.lineId)).length
  const longest = Math.max(0, ...plan.lines.map(line => line.routeMeters), ...picks.map(pick => pick.routeMeters))
  const findings: Finding[] = []
  for (const demand of demands) {
    const placed = plan.lines.find(line => line.lineId === demand.lineId)
    const pick = pickedRoute.get(demand.lineId)
    if (pick) {
      findings.push({
        id: pick.lineId, title: pick.lineName,
        detail: pick.routeLabel + ' · ' + pick.reelId + ' 已领 ' + pick.meters + ' m（沿途 ' + pick.routeMeters + ' m）',
        value: pick.routeMeters + ' m', tone: 'good',
      })
    } else if (placed) {
      findings.push({
        id: placed.lineId, title: placed.name,
        detail: placed.routeLabel + ' · ' + placed.reelId + ' 裁 ' + placed.required + ' m（沿途 ' + placed.routeMeters + ' m + 余量 ' + placed.allowance + ' m）',
        value: placed.routeMeters + ' m', tone: 'good',
      })
    } else if (!demand.routed) {
      findings.push({ id: demand.lineId, title: demand.name, detail: demand.from + ' → ' + demand.to + ' 无满足余量与线盘长度的可用路径。', value: '待改线', tone: 'warn' })
    } else {
      findings.push({
        id: demand.lineId, title: demand.name,
        detail: demand.routeLabel + ' · 需裁 ' + demand.required + ' m，整批线盘没有足够余长，可换盘或补盘。',
        value: '缺盘位', tone: 'warn',
      })
    }
  }
  const open = demands.length - count
  return {
    headline: !demands.length ? '没有入选信号端口' : plan.complete ? (demands.length + ' 条信号已配齐全批线盘') : open + ' 条信号待安排',
    summary: plan.complete
      ? '同一批线盘的余长已覆盖全部线路；每条线路按沿途实长加两端余量一次裁足，配盘编号见下方。'
      : '按优先级依次分配走线并从同批线盘裁线；余长不足的线路会标出缺盘位，可换盘或补盘后再算。',
    metrics: [
      { label: '已配盘', value: count + ' / ' + demands.length, detail: plan.complete ? '整批可一次裁齐' : open + ' 条缺盘位' },
      { label: '最长路径', value: longest + ' m', detail: '实际经过的线槽长度' },
      { label: '盘余长', value: String(capacities.reduce((sum, reel) => sum + reel.capacity, 0)) + ' m', detail: '同一批 ' + capacities.length + ' 盘可用' },
      { label: '满槽', value: String(edges.filter(edge => occupation.get(edge.id) === edge.quota).length), detail: '没有剩余线位' },
    ],
    findings,
    plot: {
      title: '线盘余长与线路所需',
      unit: 'm',
      variant: 'range',
      marks: [
        ...capacities.map(reel => ({ label: reel.id, value: plan.capacityLeft[reel.id] ?? reel.capacity, limit: reel.capacity, group: reel.name })),
        ...demands.filter(demand => demand.routed).map(demand => ({ label: demand.name, value: demand.required, group: '每条线路' })),
      ],
    },
  }
}
