import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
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

function icsEscape(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

function icsUtc(ms: number) {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

export function exportIcs(p: Profile, outPath?: string) {
  const items = catalog.schools
    .filter((r) => p.programs[r.id])
    .flatMap((r) =>
      pending(r, p).map((e) => ({
        ...e,
        name: r.name,
        url: r.url,
        notes: r.notes,
      })),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
  ensure(items.length > 0, '没有可导出的未完成截止日期')
  const stamp = icsUtc(Date.now())
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Class TAO//2027 Fall//ZH',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Class TAO 2027 Fall 截止日历',
  ]
  for (const item of items) {
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${catalog.season}-${item.project}-${item.id}@classtao`)
    lines.push(`SEQUENCE:${catalog.revision % 2147483647}`)
    lines.push(`DTSTAMP:${stamp}`)
    if (item.date.length === 10) {
      const d = item.date.replace(/-/g, '')
      const next = new Date(Date.parse(item.date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10).replace(/-/g, '')
      lines.push(`DTSTART;VALUE=DATE:${d}`)
      lines.push(`DTEND;VALUE=DATE:${next}`)
    } else {
      const endMs = Date.parse(item.date)
      const startMs = endMs - 30 * 60 * 1000
      lines.push(`DTSTART:${icsUtc(startMs)}`)
      lines.push(`DTEND:${icsUtc(endMs)}`)
    }
    lines.push(`SUMMARY:${icsEscape(`${item.name} · ${item.task}`)}`)
    lines.push(`DESCRIPTION:${icsEscape(`${display(item.date)}\n官方入口：${item.url}\n${item.notes}`)}`)
    lines.push(`URL:${item.url}`)
    for (const [trigger, label] of [
      ['-P7D', '提前7天提醒'],
      ['-P2D', '提前2天提醒'],
    ]) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:${trigger}`, `DESCRIPTION:${label}`, 'END:VALARM')
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  const dest = resolve(outPath || join(p.folder, 'ClassTAO-2027-Fall-截止日历.ics'))
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, lines.join('\r\n') + '\r\n', 'utf8')
  return {
    data: { file: dest, count: items.length },
    lines: [`已导出 ${items.length} 个截止节点到 ${dest}`, '双击即可导入 Apple 日历 / Google Calendar / 飞书日历'],
  }
}

export function tasks(p: Profile, mode: string, id: string, event: string) {
  if (mode === 'ics') return exportIcs(p, id)
  ensure(['today', 'list', 'done', 'reopen', 'ics'].includes(mode), '可用 task list、today、done、reopen、ics')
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
  const entries = Object.entries(p.facts)
  return {
    data: { fields: Object.keys(p.facts), facts: p.facts },
    lines: entries.length ? entries.map(([k, v]) => `${k} · ${v}`) : ['已记录字段 暂无'],
  }
}
