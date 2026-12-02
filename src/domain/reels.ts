import type { Reel } from '../core/types'

/** 装台批 A-1120 的可用线盘。全部线路从这一批盘上裁线。 */
export const seedReels: Reel[] = [
  { id: 'R-01', name: '蓝盘 3×2.5', batch: 'A-1120', length: 60, note: '主通道信号备用' },
  { id: 'R-02', name: '红盘 3×2.5', batch: 'A-1120', length: 45, note: '一根盘可裁多条短线路' },
  { id: 'R-03', name: '黄盘 3×2.5', batch: 'A-1120', length: 45, note: '优先给返送监听' },
]
