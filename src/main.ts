#!/usr/bin/env -S node --no-warnings=ExperimentalWarning
import { parseArgs } from 'node:util'
import { join, resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline/promises'
import { context } from './context'
import {
  start,
  root,
  catalog,
  updatedAt,
  profile,
  loadPack,
  pick,
  drop,
  school,
  InputError,
  ensure,
  State,
  version,
  display,
} from './state'
import { tasks, facts } from './tasks'
import { summary, material, apply } from './work'

const help = `Class TAO  ·  2027 Fall  ·  v${version}
  tao init [--name 称呼] [--dir 目录] [--pack 选校包]
  tao status | context | doctor
  tao school list [关键词] [--mine] | get 项目 | compare 项目... | add 项目... | remove 项目... | import 选校包 | note 项目 [备注]
  tao profile list | use 称呼 | set 字段 值 | show [字段] | forget 字段
  tao task list | today | done 项目 事项编号 | reopen 项目 事项编号 | ics [输出文件]
  tao material list [项目] | check 项目 文件 [--kind 类型] | add 项目 文件 [--kind 类型] | remove 项目 [文件] [--kind 类型]
  tao apply start 项目 | resume 项目 | uncertain 项目 | confirm 项目 [阶段] [--file 回执]
  选项：--json 输出结构化结果，--profile 称呼 临时指定本地档案，--version 查看版本。`

const json = process.argv.includes('--json')
process.umask(0o077)
const emit = (x: unknown) => console.log(JSON.stringify(x))

type Answer = { data: unknown; lines: string[] }
const answer = (data: unknown, ...lines: string[]): Answer => ({ data, lines })

async function init(s: State, name: string, folder: string, pack?: string) {
  if (!name && !json && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    try {
      name = (await rl.question('欢迎使用 Class TAO。本地档案称呼：')).trim()
      if (!pack) pack = (await rl.question('个人选校包路径（可直接回车跳过）：')).trim()
    } finally {
      rl.close()
    }
  }
  ensure(
    /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u.test(name) && !(name in Object.prototype),
    '请用 --name 指定本地称呼',
  )
  const ids = pack ? loadPack(pack) : []
  const dir = resolve(folder || join(homedir(), 'Documents', 'ClassTAO', name))
  const previous = s.profiles[name]
  ensure(!previous || !folder || previous.folder === dir, '同名档案已存在，请用 profile use 或另取称呼')
  if (!previous) {
    ensure(!Object.values(s.profiles).some((p) => p.folder === dir), '目录已属于另一个档案')
    for (const f of ['个人资料', '作品集', '文书', '申请']) mkdirSync(join(dir, f), { recursive: true })
    s.profiles[name] = { name, folder: dir, programs: {}, facts: {}, files: [] }
  }
  s.current = name
  const p = profile(s)
  pick(p, ids)
  const { rows, lines } = summary(p)
  return answer(
    { profile: p.name, folder: p.folder, projects: rows.length, rows },
    '本地档案已就绪 · ' + p.name + ' · ' + rows.length + ' 个项目',
    ...lines.slice(0, 3),
    rows.length ? '可运行 tao task today 查看近期截止' : '可运行 tao school list 浏览 66 个项目',
  )
}

function schools(s: State, cmd: string, args: string[], mine: boolean) {
  if (cmd === 'list') {
    const q = args.join(' ').toLowerCase()
    const current = mine ? profile(s) : null
    const result = catalog.schools
      .filter(
        (r) =>
          (!current || current.programs[r.id]) &&
          [r.name, r.id, r.program, r.university, r.region].join(' ').toLowerCase().includes(q),
      )
      .map(({ id, name, region, degree }) => ({ id, name, region, degree }))
    return answer(result, ...result.map((x) => x.id.padEnd(22) + x.name), result.length + ' 个项目')
  }
  ensure(args.length > 0, '请指定项目编号或选校包文件')
  if (cmd === 'add' || cmd === 'import') {
    const ids = cmd === 'import' ? loadPack(args[0]) : args
    pick(profile(s), ids)
    return answer(ids, '已加入 ' + ids.join('、'))
  }
  if (cmd === 'remove') {
    drop(profile(s), args)
    return answer(args, '已移出 ' + args.join('、'))
  }
  if (cmd === 'note') {
    const [id, ...rest] = args
    const p = profile(s)
    school(id)
    ensure(p.programs[id], '请先用 school add 加入选校')
    if (rest.length > 0) {
      const text = rest.join(' ').trim()
      ensure(text.length <= 300, '备注不超过 300 字')
      if (text) p.programs[id].note = text
      else delete p.programs[id].note
    }
    const note = p.programs[id].note || ''
    return answer({ id, note }, note ? `${id} 备注：${note}` : `${id} 暂无备注`)
  }
  ensure(cmd === 'get' || cmd === 'compare', '未知学校操作')
  const items = args.map((id) => school(id))
  return answer(
    items,
    ...items.map(
      (r) =>
        [
          r.name,
          r.university,
          r.program,
          ...r.events.map((e) => display(e.date) + '  ' + e.title),
          r.notes,
          r.url,
          cmd === 'get' ? r.details : [r.portfolio, r.language, r.fees].map((x) => x.join('、')).join('\n'),
        ].join('\n') + '\n',
    ),
  )
}

const UPDATE_BASE = process.env.TAO_UPDATE_URL ?? 'https://raw.githubusercontent.com/fullnonstop/class-tao-cli/main'
const UPDATE_TTL_MS = 24 * 3600 * 1000

function isNewerVersion(remote: string | undefined, local: string) {
  if (!remote) return false
  const a = remote.split('.').map(Number)
  const b = local.split('.').map(Number)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] || 0) - (b[i] || 0)
    if (diff !== 0) return diff > 0
  }
  return false
}

async function checkUpdate(s: State, persist: boolean) {
  const base = UPDATE_BASE.replace(/\/+$/, '')
  let latest = s.updateCheck
  if (base && base !== 'off' && base !== '0' && (persist || !latest || Date.now() - latest.at >= UPDATE_TTL_MS)) {
    try {
      const [pkgRes, catRes] = await Promise.all([
        fetch(base + '/package.json', { signal: AbortSignal.timeout(2000) }),
        fetch(base + '/data/catalog.json', { signal: AbortSignal.timeout(2000) }),
      ])
      const remoteVersion = pkgRes.ok ? (await pkgRes.json())?.version : undefined
      const remoteRevision = catRes.ok ? (await catRes.json())?.revision : undefined
      if (typeof remoteVersion === 'string' || typeof remoteRevision === 'number') {
        latest = { at: Date.now(), remoteVersion, remoteRevision }
        if (persist) s.updateCheck = latest
      }
    } catch {
      if (persist) {
        if (!s.updateCheck) s.updateCheck = { at: Date.now() }
        else s.updateCheck.at = Date.now()
      }
    }
  }
  const hasNewer = Boolean(
    latest &&
      (isNewerVersion(latest.remoteVersion, version) ||
        (typeof latest.remoteRevision === 'number' && latest.remoteRevision > catalog.revision)),
  )
  if (!hasNewer || !latest) return null
  return {
    available: true,
    remoteVersion: latest.remoteVersion || version,
    remoteRevision: latest.remoteRevision || catalog.revision,
    hint: '发现新版院校数据或工具，可在仓库目录运行 git pull && npm run build 更新',
  }
}

async function execute(argv: string[]) {
  const {
    positionals: [cmd, sub, ...args],
    values: v,
  } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      profile: { type: 'string' },
      name: { type: 'string' },
      dir: { type: 'string' },
      file: { type: 'string' },
      kind: { type: 'string' },
      pack: { type: 'string' },
      mine: { type: 'boolean' },
      yes: { type: 'boolean' },
      json: { type: 'boolean' },
      version: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  const { state: s, db, save } = start()
  try {
    const original = s.current
    if (v.profile !== undefined) {
      ensure(
        cmd !== 'init' && !(cmd === 'profile' && sub === 'use') && Object.hasOwn(s.profiles, v.profile),
        '请核对本地档案名',
      )
      s.current = v.profile
    }
    let out: Answer
    if (cmd === 'context') {
      const data = context(s)
      out = answer(data, JSON.stringify(data, null, 2))
    } else if (cmd === 'init') {
      out = await init(s, v.name || '', v.dir || '', v.pack)
    } else if (cmd === 'school') {
      out = schools(s, sub, args, !!v.mine)
    } else if (cmd === 'profile' && sub === 'list') {
      const names = Object.keys(s.profiles)
      out = answer(names, ...names.map((n) => (s.current === n ? '● ' : '  ') + n))
    } else if (cmd === 'profile' && sub === 'use') {
      ensure(Object.hasOwn(s.profiles, args[0]), '没有这个本地档案')
      s.current = args[0]
      out = answer(true, '已切换本地档案：' + args[0])
    } else if (cmd === 'profile') {
      out = facts(profile(s), sub, args[0], args.slice(1).join(' ').trim())
    } else if (cmd === 'task') {
      out = tasks(profile(s), sub, args[0], args[1])
    } else if (cmd === 'status') {
      const p = profile(s)
      const { rows, lines } = summary(p)
      out = answer(rows, p.name + ' · ' + rows.length + ' 个项目', ...lines)
    } else if (cmd === 'material' || cmd === 'portfolio') {
      out = await material(profile(s), sub, args[0], args[1], v.kind)
    } else if (cmd === 'apply') {
      out = await apply(profile(s), sub, args[0], args[1], v.file || '')
    } else if (cmd === 'doctor') {
      const update = await checkUpdate(s, true)
      const info = {
        version,
        season: catalog.season,
        revision: catalog.revision,
        updatedAt,
        projects: catalog.schools.length,
        home: root,
        profile: s.current || null,
        update,
      }
      out = answer(
        info,
        `Class TAO v${version} · ${catalog.season} · ${info.projects} 个项目 (更新于 ${updatedAt})`,
        `本地目录 ${root} · 当前档案 ${info.profile || '未初始化'}`,
        update ? update.hint : '当前已是最新版本',
      )
    } else {
      throw new InputError('未知命令，请运行 tao help')
    }
    const update = cmd === 'context' || cmd === 'status' ? await checkUpdate(s, false) : cmd === 'doctor' ? (out.data as { update: unknown }).update : null
    if (v.profile !== undefined) s.current = original
    save()
    return {
      result: {
        ok: true,
        schema_version: 1,
        revision: catalog.revision,
        updatedAt,
        ...(update ? { update } : {}),
        data: out.data,
      },
      lines: update && cmd !== 'doctor' ? [(update as { hint: string }).hint, ...out.lines] : out.lines,
    }
  } finally {
    db.close()
  }
}

async function main() {
  const argv = process.argv.slice(2)
  if (argv.includes('--version')) return json ? emit({ ok: true, version }) : console.log(version)
  if (!argv.length || argv[0] === 'help' || argv.includes('--help')) {
    return json ? emit({ ok: true, help }) : console.log(help)
  }
  const { result, lines } = await execute(argv)
  if (json) emit(result)
  else console.log(lines.join('\n'))
}

main().catch((err) => {
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
  const message =
    err instanceof InputError
      ? err.message
      : code.startsWith('ERR_PARSE_ARGS_') && err instanceof Error
        ? '参数错误：' + err.message
        : '操作未完成，请检查参数或本地文件路径'
  if (json) emit({ ok: false, error: message })
  else console.error(message)
  process.exitCode = 1
})
