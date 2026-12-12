import { existsSync } from 'node:fs'
import { Profile, School, catalog, ensure, school, pending, display } from './state'
import rules from '../data/rules.json'

type Rule = {
  required?: Record<string, string>
  flow?: { id: string; step: string; next: string; proof: string }[]
}

export function rule(id: string): Rule {
  return (rules as Record<string, Rule>)[id] ?? {}
}

export function missing(p: Profile, r: School) {
  const fields = rule(r.id).required
  if (!fields) return null
  return Object.entries(fields)
    .filter(
      ([kind]) =>
        !p.files.some(
          (f) => f.kind === kind && (f.project === r.id || f.project === 'all') && existsSync(f.path),
        ),
    )
    .map(([, label]) => label)
}

export function tasks(p: Profile, mode: string, id: string, event: string) {
  ensure(['today', 'list', 'done', 'reopen'].includes(mode), '可用 task list、today、done、reopen')
  p.completed ??= {}
  if (mode === 'done' || mode === 'reopen') {
    const r = school(id)
    ensure(p.programs[id] && r.events.some((e) => e.id === event), '请先检查选校项目与事项编号')
    const key = id + '/' + event
    if (mode === 'done') p.completed[key] = JSON.stringify(r.events.find((e) => e.id === event))
    else delete p.completed[key]
  }
  const rows = catalog.schools
    .filter((r) => p.programs[r.id])
    .flatMap((r) => pending(r, p))
    .sort((a, b) => a.date.localeCompare(b.date))
  return {
    data: rows,
    lines: rows.length
      ? rows.map((x) => display(x.date) + ' · ' + x.project + ' · ' + x.task + ' (#' + x.id + ')')
      : ['没有待办日期，请查看 status 确认未定日期和等待事项'],
  }
}

export function facts(p: Profile, cmd: string, key: string, value: string) {
  const keys = ['degree', 'major', 'language', 'interest', 'budget', 'graduation']
  if (cmd === 'set') {
    ensure(keys.includes(key) && value && value.length <= 160, '可记录字段 ' + keys.join('、'))
    p.facts[key] = value
  } else if (cmd === 'forget') {
    ensure(key, '请指定要删除的字段')
    delete p.facts[key]
  } else {
    ensure(cmd === 'show', '可用 profile list、use、set、show 或 forget')
  }
  if (cmd === 'show' && key) {
    ensure(Object.hasOwn(p.facts, key), '尚未记录该字段')
    return { data: { [key]: p.facts[key] }, lines: [key + ' · ' + p.facts[key]] }
  }
  const fields = Object.keys(p.facts)
  return { data: { fields }, lines: ['已记录字段 ' + (fields.join('、') || '暂无')] }
}
