import { useState } from 'react'
import type { Reel } from '../core/types'
import { Button } from '../library'
import FieldInput from './FieldInput'
import type { Field } from '../core/types'

const fields: Field[] = [
  { key: 'id', label: '盘号', type: 'text' },
  { key: 'name', label: '线盘名称', type: 'text' },
  { key: 'batch', label: '批次', type: 'text' },
  { key: 'length', label: '余长', type: 'number', unit: 'm', min: 0, max: 500 },
  { key: 'note', label: '备注', type: 'text' },
]

type Props = { source: Reel | ''; onSave: (reel: Reel) => string; onClose: () => void }

export default function ReelEditor({ source, onSave, onClose }: Props) {
  const [reel, setReel] = useState<Reel>(() => source || { id: '', name: '', batch: 'A-1120', length: 45, note: '' })
  const [error, setError] = useState('')
  const isNew = !source || !source.id
  return <div className="edit-layer" onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
    <section className="edit-sheet" role="dialog" aria-modal="true" aria-labelledby="reel-heading">
      <div className="editor-title"><h2 id="reel-heading">{isNew ? '新增线盘' : '编辑线盘 ' + source.id}</h2><Button onClick={onClose}>关闭</Button></div>
      <form className="form-grid" noValidate onSubmit={event => {
        event.preventDefault()
        if (isNew && !reel.id.trim()) { setError('请填写盘号。'); return }
        const saving = { ...reel, id: isNew ? reel.id.trim() : source.id, length: Number(reel.length) }
        const message = onSave(saving)
        if (message) setError(message)
        else onClose()
      }}>
        {isNew && <FieldInput field={fields[0]} value={reel.id} onValue={value => setReel({ ...reel, id: String(value) })} />}
        <FieldInput field={fields[1]} value={reel.name} onValue={value => setReel({ ...reel, name: String(value) })} />
        <FieldInput field={fields[2]} value={reel.batch} onValue={value => setReel({ ...reel, batch: String(value) })} />
        <FieldInput field={fields[3]} value={reel.length} onValue={value => setReel({ ...reel, length: Number(value) })} />
        <FieldInput field={fields[4]} value={reel.note ?? ''} onValue={value => setReel({ ...reel, note: String(value) })} />
        {error && <p role="alert" className="feedback">{error}</p>}
        <div className="actions action-row"><Button primary type="submit">保存线盘</Button></div>
      </form>
    </section>
  </div>
}
