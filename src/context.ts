import { existsSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { State, catalog, updatedAt, version, school, due } from './state'
import { summary } from './work'
import { rule } from './tasks'

function listNotes(folder: string) {
  const out: { scope: string; name: string; path: string }[] = []
  const scan = (dir: string, scope: string) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(md|txt)$/i.test(entry.name)) {
        out.push({ scope, name: entry.name, path: join(dir, entry.name) })
      }
    }
  }
  scan(join(folder, '个人资料'), 'all')
  const applyDir = join(folder, '申请')
  if (existsSync(applyDir)) {
    for (const sub of readdirSync(applyDir, { withFileTypes: true })) {
      if (sub.isDirectory()) scan(join(applyDir, sub.name), sub.name)
    }
  }
  return out
}

export function context(s: State) {
  const p = s.profiles[s.current]
  const now = Date.now()
  const base = {
    version,
    season: catalog.season,
    revision: catalog.revision,
    updatedAt,
    totalProjects: catalog.schools.length,
  }
  if (!p) return { ...base, profile: null, projects: [] }
  const projects = summary(p).rows.map(({ id, name, stage, note, missing }) => {
    const r = school(id)
    return {
      id,
      name,
      stage,
      note,
      url: r.url,
      notes: r.notes,
      missing,
      checkpoint: rule(id).flow?.[p.programs[id].evidence.length] ?? null,
      events: r.events.map((e) => ({
        ...e,
        key: [catalog.season, p.name, id, e.id].join('/'),
        precision: e.date.length === 10 ? 'school_local_date' : 'instant',
        past: due(e.date) < now,
        closed: stage === '已提交' || p.completed?.[id + '/' + e.id] === JSON.stringify(e),
      })),
    }
  })
  return {
    ...base,
    profile: p.name,
    folder: p.folder,
    facts: p.facts,
    notes: listNotes(p.folder),
    materials: p.files.map((f) => ({
      project: f.project,
      kind: f.kind,
      name: basename(f.path),
      path: f.path,
      exists: existsSync(f.path),
    })),
    projects,
  }
}
