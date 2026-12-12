import { missing, rule } from './tasks'
import { basename, resolve, join } from 'node:path'
import { copyFileSync, constants, existsSync, mkdirSync } from 'node:fs'
import { inspectFile, checkSpec } from './inspect.mjs'
import { Profile, ensure, school, InputError, pending, display } from './state'

function guidance(id: string, step: string) {
  if (step === '准备中') return '确认轮次与申请入口'
  if (step === '已提交') return '已登记提交，关注学校通知'
  if (step === '结果待核实') return '结果待核实，请先查看门户，切勿重新提交'
  return rule(id).flow?.find((item) => item.step === step)?.next ?? '网申进行中，核对门户后确认提交'
}

export function summary(p: Profile) {
  const rows = Object.entries(p.programs)
    .map(([id, x]) => {
      const r = school(id)
      const events = pending(r, p)
      const next = guidance(id, x.step)
      const files = p.files.filter((f) => f.project === id || f.project === 'all')
      const gaps = missing(p, r)
      const lost = files.some((f) => !existsSync(f.path))
      return {
        id,
        name: r.name,
        stage: x.step,
        note: x.note || '',
        next,
        events,
        materials: files.length,
        missing: gaps,
        attention: lost
          ? '材料路径已失效'
          : gaps?.length
            ? '未登记 ' + gaps.join('、')
            : !files.length
              ? '尚未登记材料'
              : '核对材料版本',
        dateNote: events.length ? '' : r.notes,
      }
    })
    .sort((a, b) => (a.events[0]?.date || 'z').localeCompare(b.events[0]?.date || 'z'))
  const lines = rows.map((r) => {
    const e = r.events[0]
    const date = e ? display(e.date) + ' ' + e.task : r.stage === '已提交' ? '已登记提交' : r.dateNote
    const extra = r.note ? '\n  备注：' + r.note : ''
    return r.name + '  [' + r.id + ']\n  ' + date + '\n  ' + r.next + ' · ' + r.attention + extra
  })
  return { rows, lines }
}

async function inspect(path: string) {
  ensure(path, '请指定一个文件')
  try {
    return await inspectFile(path)
  } catch (err) {
    throw new InputError(err instanceof Error ? err.message : '无法检查文件，请选择本机可读的普通文件')
  }
}

export async function material(p: Profile, cmd: string, id: string, file: string, kind?: string) {
  if (cmd === 'list') {
    if (id && id !== 'all') school(id)
    const items = p.files
      .filter((f) => !id || f.project === id || f.project === 'all')
      .map((f) => ({ project: f.project, kind: f.kind, name: basename(f.path), path: f.path, exists: existsSync(f.path) }))
    return {
      data: items,
      lines: items.length
        ? items.map((x) => `${x.project} · ${x.kind} · ${x.name} · ${x.exists ? '文件存在' : '路径已失效'}`)
        : ['尚未登记材料'],
    }
  }
  if (cmd === 'remove') {
    ensure(id, '请指定项目编号（或 all）')
    if (id !== 'all') school(id)
    ensure(file || kind, '请指定要移除的文件路径或 --kind 类型')
    const target = file ? resolve(file) : ''
    const before = p.files.length
    p.files = p.files.filter(
      (f) => !(f.project === id && (!target || f.path === target) && (!kind || f.kind === kind)),
    )
    const removed = before - p.files.length
    ensure(removed > 0, '未找到匹配的材料登记')
    return { data: { removed }, lines: [`已移除 ${removed} 条材料登记`] }
  }
  const actualKind = kind || 'portfolio'
  ensure(['check', 'add'].includes(cmd), '请选择 material list、check、add 或 remove')
  if (id !== 'all') school(id)
  ensure(['portfolio', 'cv', 'statement', 'transcript', 'language', 'other'].includes(actualKind), '未知材料类型')
  const info = await inspect(file)
  const { sha256, ...meta } = info
  const spec = actualKind === 'portfolio' && id !== 'all' ? school(id).spec : null
  const result = checkSpec(info, spec || {})
  if (!spec) result.warnings.push('仅提取客观文件规格，请对照项目要求人工核对')
  const record = p.files.find((f) => f.path === resolve(file) && f.project === id && f.kind === actualKind)
  if (record && record.hash !== sha256) result.warnings.push('文件内容与上次登记不同')
  if (cmd === 'add') {
    if (record) record.hash = sha256
    else p.files.push({ project: id, kind: actualKind, path: resolve(file), hash: sha256 })
  }
  const line = [
    info.ext || '无扩展名',
    info.bytes + ' 字节',
    info.pages === null ? '' : info.pages + ' 页',
    cmd === 'add' ? '已登记引用' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return { data: { ...meta, ...result }, lines: [line, ...result.errors, ...result.warnings] }
}

async function archiveReceipt(p: Profile, id: string, stage: string, file: string, existing: string[]) {
  const info = await inspect(file)
  ensure(info.bytes > 0 && !existing.includes(info.sha256), '回执为空或重复')
  const folder = join(p.folder, '申请', id, '提交回执')
  mkdirSync(folder, { recursive: true })
  const dest = join(folder, stage + '-' + info.sha256.slice(0, 16) + '.receipt')
  if (!existsSync(dest)) copyFileSync(file, dest, constants.COPYFILE_EXCL)
  ensure((await inspect(dest)).sha256 === info.sha256, '回执副本不一致')
  return info.sha256
}

export async function apply(p: Profile, cmd: string, id: string, stage: string, file: string) {
  const r = school(id)
  const x = p.programs[id]
  ensure(x, '尚未加入该选校', `先运行 tao school add ${id}`)
  ensure(['start', 'resume', 'confirm', 'uncertain'].includes(cmd), '未知进度操作', '运行 tao apply --help 查看可用操作')
  const flow = rule(id).flow
  if (!flow) {
    if (cmd === 'start' && x.step === '准备中') x.step = '网申进行中'
    if (cmd === 'uncertain') {
      ensure(x.step !== '已提交', '该项目已标记提交')
      x.step = '结果待核实'
    }
    if (cmd === 'confirm') {
      ensure(x.step !== '已提交', '该项目已标记提交')
      const proof = file ? await archiveReceipt(p, id, stage || 'submitted', file, x.evidence) : '本人确认已提交'
      x.evidence.push(proof)
      x.step = '已提交'
    }
    const next = guidance(id, x.step)
    return {
      data: { stage: x.step, next, url: r.url, notes: r.notes, confirmed: x.evidence.length, checkpoint: null },
      lines: [r.name, x.step, next, r.url],
    }
  }
  const index = x.evidence.length
  if (cmd === 'start' && x.step === '准备中') x.step = flow[0].step
  if (cmd === 'uncertain') {
    ensure(index < flow.length, '该申请已完成登记')
    x.step = '结果待核实'
  }
  if (cmd === 'confirm') {
    ensure(x.step !== '准备中', '尚未开始记录该项目进度', `先运行 tao apply start ${id}`)
    ensure(index < flow.length && stage === flow[index].id, '阶段不匹配或已登记', `运行 tao apply resume ${id} 查看当前阶段`)
    const proof =
      flow[index].proof === 'file'
        ? await archiveReceipt(p, id, stage, file, x.evidence)
        : '本人确认编号已收到'
    x.evidence.push(proof)
    x.step = flow[index + 1]?.step ?? '已提交'
  }
  const next = guidance(id, x.step)
  return {
    data: {
      stage: x.step,
      next,
      url: r.url,
      confirmed: x.evidence.length,
      checkpoint: flow[x.evidence.length] ?? null,
    },
    lines: [r.name, x.step, next, r.url],
  }
}
