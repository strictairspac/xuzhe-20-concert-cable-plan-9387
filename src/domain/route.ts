import type { Item, Parameters } from '../core/types'

export type Edge = { id: string; label: string; from: string; to: string; length: number; quota: number; path: string }
type Candidate = { at: string; meters: number; cost: number; edges: Edge[] }

export function shortestEdgePath(edges: Edge[], from: string, to: string, meters: number, penalty: number) {
  const candidates: Candidate[] = [{ at: from, meters: 0, cost: 0, edges: [] }]
  while (candidates.length) {
    candidates.sort((a, b) => a.cost - b.cost || a.meters - b.meters)
    const current = candidates.shift()!
    if (current.at === to) return current
    for (const edge of edges) {
      if (edge.from !== current.at && edge.to !== current.at) continue
      const next = edge.from === current.at ? edge.to : edge.from
      const earlier = current.edges.some(previous => previous.from === next || previous.to === next) || next === from
      const length = current.meters + edge.length
      if (earlier || length > meters) continue
      candidates.push({ at: next, meters: length, cost: current.cost + edge.length + (edge.path === '横跨' ? penalty : 0), edges: [...current.edges, edge] })
    }
  }
}

export type RouteResult = { lineId: string; name: string; from: string; to: string; found: boolean; meters: number; edgeIds: string[] }

export function usableEdges(items: Item[], parameters: Parameters): Edge[] {
  return items.filter(item => item.values.type === '线槽').map(item => ({
    id: item.id, label: item.name, from: String(item.values.from).trim(), to: String(item.values.to).trim(),
    length: Number(item.values.length), quota: Math.floor(Number(item.values.quota)), path: String(item.values.path),
  })).filter(edge => edge.from !== edge.to && (parameters.north !== '封闭' || edge.path !== '北通道'))
}

export function signalRecords(items: Item[]) {
  return items.filter(item => item.values.type === '线路')
    .sort((a, b) => Number(a.values.quota) - Number(b.values.quota) || a.id.localeCompare(b.id))
}

/** 按优先级依次分配，占满的线槽不再出现在可用图里。 */
export function allocateRoutes(items: Item[], parameters: Parameters): { edges: Edge[]; routes: RouteResult[] } {
  const edges = usableEdges(items, parameters)
  const occupation = new Map<string, number>()
  const routes: RouteResult[] = []
  for (const signal of signalRecords(items)) {
    const available = edges.filter(edge => (occupation.get(edge.id) ?? 0) < edge.quota)
    const from = String(signal.values.from).trim()
    const to = String(signal.values.to).trim()
    const allowance = Math.max(0, Number(parameters.allowance) || 0)
    const path = from === to ? undefined : shortestEdgePath(available, from, to, Number(signal.values.length) - allowance, Number(parameters.penalty))
    if (!path) {
      routes.push({ lineId: signal.id, name: signal.name, from, to, found: false, meters: 0, edgeIds: [] })
      continue
    }
    for (const edge of path.edges) occupation.set(edge.id, (occupation.get(edge.id) ?? 0) + 1)
    routes.push({ lineId: signal.id, name: signal.name, from, to, found: true, meters: path.meters, edgeIds: path.edges.map(edge => edge.id) })
  }
  return { edges, routes }
}
