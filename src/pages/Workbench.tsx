import { useState } from 'react'
import { Link } from 'react-router-dom'
import { meta } from '../core/workspace'
import { controls, scenarios } from '../domain/controls'
import { pickedMetersByReel } from '../core/pickmeters'
import { lineDemands } from '../domain/pickup'
import { planFor, useWorkspace, workspace } from '../store'
import { Button } from '../library'
import FieldInput from '../components/FieldInput'
import ReelPlan from '../components/ReelPlan'
import ResultPanel from '../components/ResultPanel'
import ScenarioPicker from '../components/ScenarioPicker'
import SectionHead from '../components/SectionHead'

export default function Workbench() {
  const { items, role, runs, reels, picks, attempts } = useWorkspace()
  // 领料权限只给录入员与复核员，访客只能看已有结论。
  const [scenarioIndex, setScenario] = useState(0)
  const [values, setValues] = useState({ ...scenarios[0].values })
  const [excluded, setExcluded] = useState<string[]>([])
  const [error, setError] = useState('')
  const [pickup, setPickup] = useState('')
  const run = runs[0]
  const selected = items.filter(item => !excluded.includes(item.id))
  const selectedIds = selected.map(item => item.id)
  const plan = planFor(selected, values, reels, picks)
  const capacities = pickedMetersByReel(picks)
  const editable = role === 'operator' || role === 'reviewer'
  function choose(index: number) {
    setScenario(index)
    setValues({ ...scenarios[index].values })
    setError('')
  }
  function toggle(id: string) {
    setExcluded(excluded.includes(id) ? excluded.filter(value => value !== id) : [...excluded, id])
  }
  return <main>
    <SectionHead title={meta.modules[2]} hint="选择方案与输入记录，配齐全批走线和线盘后再演算。" />
    <div className="work-grid">
      <form className="panel" noValidate onSubmit={event => {
        event.preventDefault()
        setError(workspace.run(values, scenarios[scenarioIndex].name, selectedIds))
      }}>
        <h2>演算方案</h2><ScenarioPicker active={scenarioIndex} onChoose={choose} />
        <div className="form-grid compact">
          {controls.map(field => <FieldInput key={field.key} field={field} value={values[field.key] ?? ''}
            onValue={value => setValues({ ...values, [field.key]: value })} />)}
        </div>
        <fieldset className="checklist"><legend>输入记录</legend>
          {items.map(item => <label key={item.id}><input type="checkbox" checked={!excluded.includes(item.id)} onChange={() => toggle(item.id)} />{item.name}</label>)}
        </fieldset>
        <div className="actions"><Button primary type="submit" disabled={role === 'reader'}>{meta.action}</Button>
          {run && <Link className="app-link" to="/handoff">转到{meta.modules[3]}</Link>}
        </div>
        {error && <p className="feedback" role="alert">{error}</p>}
      </form>
      {run ? <ResultPanel result={run.result} /> : <section className="panel"><h2>等待演算</h2><p>{meta.method}</p></section>}
    </div>
    <div className="pickup-block">
      <ReelPlan reels={reels} attempts={attempts} picks={picks} pickedMeters={capacities}
        demands={lineDemands(selected, values)} plan={plan} editable={editable} message={pickup}
        onConfirm={(attemptId, entries, lineIds) => {
          const result = workspace.confirmPickup(attemptId, entries, lineIds)
          setPickup(result)
          return result
        }}
        onResume={attemptId => {
          const resumed = workspace.resume(attemptId)
          setPickup(resumed ? '已恢复这批：' + resumed.picks.length + ' 条已领，' + resumed.remaining.length + ' 条待领。' : '找不到这批领料。')
        }}
        onUndo={attemptId => { setPickup(workspace.undoAttempt(attemptId)) }} />
    </div>
  </main>
}
