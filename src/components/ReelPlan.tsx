import { useState } from 'react'
import type { Pick, PickupAttempt, Reel } from '../core/types'
import type { PickupEntry } from '../core/state'
import { numberLabel } from '../core/workspace'
import { availableCapacities } from '../domain/pickup'
import type { BatchPlan, LineDemand } from '../domain/pickup'
import { Button, StatusPill } from '../library'

type Props = {
  reels: Reel[]
  attempts: PickupAttempt[]
  picks: Pick[]
  pickedMeters: Record<string, number>
  demands: LineDemand[]
  plan: BatchPlan
  editable: boolean
  message: string
  onConfirm: (attemptId: string, entries: PickupEntry[], lineIds: string[]) => string
  onResume: (attemptId: string) => void
  onUndo: (attemptId: string) => void
}

/** 配齐全批时导出「线路 → 盘号 → 米数」清单，供领料页面确认。 */
export function planEntries(plan: BatchPlan): PickupEntry[] {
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

export default function ReelPlan({ reels, attempts, picks, pickedMeters, demands, plan, editable, message, onConfirm, onResume, onUndo }: Props) {
  const [feedback, setFeedback] = useState('')
  const picked = new Map(picks.map(pick => [pick.lineId, pick]))
  const entries = planEntries(plan)
  const pending = entries.filter(entry => !picked.has(entry.lineId))
  const capacities = availableCapacities(reels, pickedMeters)
  const capacityById = new Map(capacities.map(reel => [reel.id, reel]))
  const demandById = new Map(demands.map(demand => [demand.lineId, demand]))
  const unfinished = attempts.filter(attempt => attempt.lineIds.some(lineId => !picked.has(lineId)))
  const latest = unfinished[0]
  const settled = pending.length === 0 && plan.missing.length === 0
  const status = settled ? { tone: 'good' as const, label: '本批已领齐' } : plan.complete ? { tone: 'good' as const, label: '整批可裁齐' } : { tone: 'warn' as const, label: '缺盘位' }

  function confirm() {
    if (!pending.length) {
      setFeedback('本批线路都已领料，无需重复确认。')
      return
    }
    const id = crypto.randomUUID()
    setFeedback(onConfirm(id, pending, entries.map(entry => entry.lineId)))
  }

  return <section className="panel" data-testid="reel-plan">
    <div className="actions"><h2>配盘与领料</h2>
      <StatusPill tone={status.tone}>{status.label}</StatusPill>
    </div>
    <p>每条线路从同一批线盘裁足沿途实长和两端余量。确认后盘号和米数固定，未领的线路可以换盘。</p>
    {latest && <div className="resume-note" role="status">
      <div><strong>有一批领料未完成</strong><small>还有 {latest.lineIds.filter(lineId => !picked.has(lineId)).length} 条线路没领到，已领的盘号和米数不会改动。</small></div>
      <Button onClick={() => onResume(latest.id)}>恢复这批</Button>
    </div>}
    <div className="table-scroll"><table aria-label="配盘方案">
      <thead><tr><th scope="col">线路</th><th scope="col">走线</th><th scope="col">所需</th><th scope="col">盘号</th><th scope="col">领料</th></tr></thead>
      <tbody>
        {picks.map(pick => {
          const demand = demandById.get(pick.lineId)
          return <tr key={pick.lineId}>
            <th scope="row">{pick.lineName || demand?.name || pick.lineId}</th>
            <td>{pick.routeLabel || demand?.routeLabel || '—'}</td>
            <td>{numberLabel(pick.meters)} m（已领固定）</td>
            <td>{pick.reelId}</td>
            <td><StatusPill tone="good">已领</StatusPill></td>
          </tr>
        })}
        {entries.map(entry => {
          if (picked.has(entry.lineId)) return null
          const reel = capacityById.get(entry.reelId)
          return <tr key={entry.lineId}>
            <th scope="row">{entry.lineName}</th>
            <td>{entry.routeLabel}</td>
            <td>{numberLabel(entry.meters)} m（沿途 {numberLabel(entry.routeMeters)} m + 余量 {numberLabel(entry.meters - entry.routeMeters)} m）</td>
            <td>{entry.reelId}{reel ? ' · ' + reel.name : ''}</td>
            <td><StatusPill>待领</StatusPill></td>
          </tr>
        })}
        {plan.missing.map(line => <tr key={line.lineId}>
          <th scope="row">{line.name}</th>
          <td>{line.routed ? line.routeLabel : '无可用走线'}</td>
          <td>{line.routed ? numberLabel(line.required) + ' m' : '—'}</td>
          <td colSpan={2}><StatusPill tone="warn">{line.routed ? '缺盘位' : '待改线'}</StatusPill></td>
        </tr>)}
      </tbody>
    </table></div>
    <div className="metrics" aria-label="盘余长">
      {capacities.map(reel => <div className="metric" key={reel.id}><dt>{reel.id} · {reel.name}</dt>
        <dd><strong>{numberLabel(reel.capacity)} m</strong><small>{reel.batch} 批次可用余长</small></dd></div>)}
    </div>
    <div className="actions action-row">
      <Button primary disabled={!editable || !pending.length} onClick={confirm}>确认领料（{pending.length} 条）</Button>
      {latest && <Button disabled={!editable} onClick={() => onUndo(latest.id)}>撤销这批</Button>}
    </div>
    {feedback && <p className="feedback" role="alert">{feedback}</p>}
    {message && <p className="feedback" role="alert">{message}</p>}
  </section>
}
