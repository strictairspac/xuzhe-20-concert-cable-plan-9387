import type { Pick } from './types'

/** 每条盘上已经领走的米数；两处以上页面使用同一计算口径。 */
export function pickedMetersByReel(picks: Pick[]) {
  const used: Record<string, number> = {}
  for (const pick of picks) used[pick.reelId] = Math.round(((used[pick.reelId] ?? 0) + pick.meters) * 100) / 100
  return used
}
