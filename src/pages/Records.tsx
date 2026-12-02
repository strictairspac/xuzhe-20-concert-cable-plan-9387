import { useState } from 'react'
import { meta } from '../core/workspace'
import { groupNames, matchingRecords } from '../core/records'
import { emptyRecord } from '../core/validation'
import type { Item, Reel } from '../core/types'
import { fields } from '../domain/records'
import ReelEditor from '../components/ReelEditor'
import { Button } from '../library'
import { useWorkspace, workspace } from '../store'
import SectionHead from '../components/SectionHead'
import RecordTable from '../components/RecordTable'
import RecordEditor from '../components/RecordEditor'

export default function Records() {
  const { items, role, reels } = useWorkspace()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [edited, setEdited] = useState<Item>()
  const [editingReel, setEditingReel] = useState<Reel | ''>()
  const editable = role === 'operator'
  const visible = matchingRecords(items, query, group)

  return <main>
    <SectionHead title={meta.modules[1]} hint="筛选本批资料。演算可直接引用这里的记录。">
      {editable && <Button primary onClick={() => setEdited(emptyRecord(fields))}>新增记录</Button>}
    </SectionHead>
    <section className="panel">
      <div className="filters">
        <label className="field"><span>搜索记录</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="名称、分组、备注或字段值" /></label>
        <label className="field"><span>分组</span><select value={group} onChange={event => setGroup(event.target.value)}><option value="">全部分组</option>
          {groupNames(items).map(name => <option key={name}>{name}</option>)}</select></label>
        <small>{visible.length} / {items.length} 条</small>
      </div>
      <RecordTable items={visible} fields={fields} editable={editable} onEdit={setEdited} />
    </section>
    <section className="panel reel-panel">
      <div className="actions"><h2>同批线盘</h2>
        {editable && <Button onClick={() => setEditingReel({ id: '', name: '', batch: 'A-1120', length: 45 })}>新增线盘</Button>}
      </div>
      <p>本批线路都从这批线盘裁线。余长会随已确认的领料扣减，补盘后可以直接重算配齐方案。</p>
      <div className="table-scroll"><table aria-label="同批线盘">
        <thead><tr><th scope="col">盘号</th><th scope="col">名称</th><th scope="col">批次</th><th scope="col">余长 m</th><th scope="col">备注</th>{editable && <th scope="col">操作</th>}</tr></thead>
        <tbody>{reels.map(reel => <tr key={reel.id}>
          <th scope="row">{reel.id}</th><td>{reel.name}</td><td>{reel.batch}</td><td>{reel.length}</td><td>{reel.note || '—'}</td>
          {editable && <td><Button className="small-button" aria-label={'编辑线盘 ' + reel.id} onClick={() => setEditingReel(reel)}>编辑</Button></td>}
        </tr>)}</tbody>
      </table></div>
    </section>
    {edited && editable && <RecordEditor source={edited} onSave={workspace.save} onRemove={workspace.remove} onClose={() => setEdited(undefined)} />}
    {editingReel !== undefined && editable && <ReelEditor source={editingReel} onSave={workspace.saveReel} onClose={() => setEditingReel(undefined)} />}
  </main>
}
