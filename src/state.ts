import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import catalogData from '../data/catalog.json'
import pkg from '../package.json'

export const version = pkg.version
export const catalog = catalogData
export const updatedAt = (() => {
  const s = String(catalog.revision)
  return s.length >= 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s
})()
export const root = resolve(process.env.TAO_HOME || join(homedir(), '.class-tao'))

export type School = (typeof catalog.schools)[number]
export type Catalog = typeof catalog
export type Progress = { step: string; evidence: string[]; note?: string }
export type Profile = {
  name: string
  folder: string
  programs: Record<string, Progress>
  files: { project: string; kind: string; path: string; hash: string }[]
  completed?: Record<string, string>
  facts: Record<string, string>
}

export class InputError extends Error {
  hint?: string
  constructor(message: string, hint?: string) {
    super(message)
    if (hint) this.hint = hint
  }
}

export function ensure(condition: unknown, message: string, hint?: string): asserts condition {
  if (!condition) throw new InputError(message, hint)
}

export function readJSON(file: string) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new InputError('无法读取 JSON 文件，请检查文件及格式')
  }
}

export function start() {
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(root, 'workspace.db'))
  db.exec(
    'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, rev INTEGER, body TEXT)',
  )
  const row = db.prepare('SELECT * FROM state WHERE id=1').get()
  const initial = {
    current: '',
    profiles: {} as Record<string, Profile>,
    updateCheck: null as null | { at: number; remoteVersion?: string; remoteRevision?: number },
  }
  const parsed = row ? JSON.parse(String(row.body)) : initial
  const state: typeof initial = {
    current: typeof parsed.current === 'string' ? parsed.current : '',
    profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
    updateCheck: parsed.updateCheck && typeof parsed.updateCheck === 'object' ? parsed.updateCheck : null,
  }
  function save() {
    const body = JSON.stringify(state)
    if (row && body === row.body) return
    const result = row
      ? db.prepare('UPDATE state SET rev=rev+1,body=? WHERE id=1 AND rev=?').run(body, row.rev)
      : db.prepare('INSERT OR IGNORE INTO state VALUES (1,1,?)').run(body)
    ensure(result.changes === 1, '另一会话更新了工作区，请重新检查状态')
  }
  return { state, save, db }
}

export type State = ReturnType<typeof start>['state']

export function profile(s: State) {
  const p = s.profiles[s.current]
  ensure(p, '尚未初始化本地档案', '先运行 tao init --name <称呼> [--pack <选校包>]')
  return p
}

export function school(id: string) {
  const r = catalog.schools.find((x) => x.id === id)
  ensure(r, '找不到该项目：' + id, '运行 tao school list <关键词> 搜索正确项目编号')
  return r
}

export function pick(p: Profile, ids: string[]) {
  for (const id of ids) {
    school(id)
    p.programs[id] ??= { step: '准备中', evidence: [] }
    mkdirSync(join(p.folder, '申请', id), { recursive: true })
  }
}

export function drop(p: Profile, ids: string[]) {
  for (const id of ids) {
    ensure(p.programs[id], '当前选校中不包含该项目：' + id)
    delete p.programs[id]
  }
}

export function loadPack(path: string): string[] {
  const pack = readJSON(path)
  ensure(pack?.season === catalog.season, '选校包年份或格式错误')
  ensure(Array.isArray(pack.program_ids) && pack.program_ids.length > 0, '选校包为空')
  return pack.program_ids.map((id: string) => school(id).id)
}

export function due(date: string) {
  return Date.parse(date.length === 10 ? date + 'T23:59:59.999-12:00' : date)
}

export function display(date: string) {
  return date.length === 10 ? date + ' 学校当地日期' : date.slice(0, 16).replace('T', ' ') + ' 北京时间'
}

export function pending(r: School, p: Profile) {
  if (p.programs[r.id]?.step === '已提交') return []
  return r.events
    .filter((e) => due(e.date) >= Date.now() && p.completed?.[r.id + '/' + e.id] !== JSON.stringify(e))
    .map((e) => ({ id: e.id, project: r.id, date: e.date, task: e.title }))
}
