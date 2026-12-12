#!/usr/bin/env -S node --no-warnings=ExperimentalWarning
import { parseArgs } from 'node:util'
import { join, resolve } from 'node:path'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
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

AGENT QUICKSTART:
  1. 新会话先跑 tao context（非 TTY 自动输出 JSON，跳过 past:true 的过期节点）
  2. 查校用 tao school list / get，别凭印象编造截止时刻与要求
  3. 标记 [read] 为只读，[write] 会更新本地 SQLite；可加 <命令> --help 查看子命令详情

Commands:
  tao init [--name 称呼] [--dir 目录] [--pack 选校包]   [write] 创建或导入本地档案
  tao context | status | doctor                        [read]  查看全盘上下文、进度或版本
  tao school list|get|compare|add|remove|import|note   [r/w]   66 项目查询、选校与单校备注
  tao profile list|use|set|show|forget                 [r/w]   本地档案与背景信息
  tao task list|today|done|reopen|ics                  [r/w]   待办截止与 .ics 日历导出
  tao material list|check|add|remove                   [r/w]   本地材料客观检查与登记
  tao apply start|resume|uncertain|confirm             [r/w]   申请阶段与回执归档

Flags: --json 强制 JSON | --text 强制文本 | --profile 称呼 | --version | --help`

const subHelp: Record<string, string> = {
  school: `tao school <subcommand>
  list [关键词] [--mine]     [read]  搜索 66 项目或仅看已选
  get <项目ID>               [read]  查看完整原文、截止与官网链接
  compare <ID1> <ID2>...     [read]  横向对比多个项目
  add <ID...>                [write] 加入个人选校
  remove <ID...>             [write] 移出个人选校
  import <选校包.json>        [write] 导入个人选校包
  note <ID> [备注]           [r/w]   查看、设置或清空("")单校备注`,
  profile: `tao profile <subcommand>
  list                       [read]  列出本机所有档案
  use <称呼>                 [write] 切换当前档案
  set <字段> <值>            [write] 记录背景(degree/major/language/interest/budget/graduation)
  show [字段]                [read]  查看已记录的全部或单项背景
  forget <字段>              [write] 删除指定背景字段`,
  task: `tao task <subcommand>
  list | today               [read]  列出全部未完成截止节点
  done <项目> <事项编号>      [write] 标记事项完成
  reopen <项目> <事项编号>    [write] 恢复已完成事项
  ics [输出路径]             [write] 导出标准 .ics 日历文件（含提前 7 天与 2 天提醒）`,
  material: `tao material <subcommand>
  list [项目|all]                         [read]  列出已登记材料（含完整 path 与存在状态）
  check <项目|all> <文件> [--kind 类型]    [read]  本地客观检查扩展名、体积与 PDF 页数
  add <项目|all> <文件> [--kind 类型]      [write] 客观检查并登记材料引用
  remove <项目|all> [文件] [--kind 类型]   [write] 移除已登记材料引用
  类型：portfolio(默认) | cv | statement | transcript | language | other`,
  apply: `tao apply <subcommand>
  start <项目>                            [write] 开始记录该项目申请进度
  resume <项目>                           [read]  查看当前阶段、下一步提示与官方入口
  uncertain <项目>                        [write] 标记结果待核实（防重复提交）
  confirm <项目> [阶段] [--file 回执]      [write] 确认完成当前阶段并可选备份回执`,
}

const json = process.argv.includes('--json') || (!process.stdout.isTTY && !process.argv.includes('--text'))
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
    const infoFile = join(dir, '个人资料', '通用信息.md')
    if (!existsSync(infoFile)) {
      writeFileSync(
        infoFile,
        '# 个人通用信息\n\n> 存放可跨校复用的基础信息（请勿存放密码或银行卡号）。\n\n## 基本信息\n\n## 教育背景\n\n## 经历与奖项\n\n## 推荐人\n\n## 语言成绩\n',
        'utf8',
      )
    }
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
      text: { type: 'boolean' },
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
  if (argv[0] && Object.hasOwn(subHelp, argv[0]) && (argv.includes('--help') || argv[1] === 'help')) {
    const text = subHelp[argv[0]]
    return json ? emit({ ok: true, help: text }) : console.log(text)
  }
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
  const hint =
    err instanceof InputError && err.hint
      ? err.hint
      : code.startsWith('ERR_PARSE_ARGS_')
        ? '运行 tao --help 或 tao <子命令> --help 查看合法参数'
        : undefined
  if (json) emit({ ok: false, error: message, ...(hint ? { hint } : {}) })
  else console.error(hint ? `${message}\n提示：${hint}` : message)
  process.exitCode = 1
})
