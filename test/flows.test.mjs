import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
const execFileAsync = promisify(execFile)
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { PDFDocument } from 'pdf-lib'

function workspace(t, extraEnv = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'taotest-'))
  t.after(() => rmSync(tmp, { force: true, recursive: true }))
  const env = { ...process.env, HOME: tmp, TAO_HOME: join(tmp, '.class-tao'), TAO_UPDATE_URL: 'off', ...extraEnv }
  function invoke(ok, ...args) {
    const x = spawnSync(process.execPath, ['dist/tao.cjs', ...args, '--json'], { env, encoding: 'utf8' })
    assert.equal(x.status, ok ? 0 : 1, x.stderr + x.stdout.slice(0, 200))
    const result = JSON.parse(x.stdout)
    assert.equal(result.ok, ok)
    return result
  }
  return { tmp, go: invoke.bind(null, true), fail: invoke.bind(null, false) }
}

test('帮助、版本、66项目查询、选校增删、本地档案隔离与待办', (t) => {
  const { go, fail, tmp } = workspace(t)
  assert.match(go('help').help, /AGENT QUICKSTART/)
  assert.match(go('material', '--help').help, /tao material/)
  assert.ok(go('--version').version)
  // Verify non-TTY auto-JSON even without passing --json
  const autoJson = spawnSync(process.execPath, ['dist/tao.cjs', '--version'], {
    env: { ...process.env, HOME: tmp, TAO_HOME: join(tmp, '.class-tao'), TAO_UPDATE_URL: 'off' },
    encoding: 'utf8',
  })
  assert.equal(JSON.parse(autoJson.stdout).ok, true)
  assert.equal(go('context').data.profile, null)
  assert.equal(go('school', 'list').data.length, 66)
  assert.equal(go('school', 'compare', 'risd-gd', 'csm-gcd').data.length, 2)

  const pack = join(tmp, 'pack.json')
  writeFileSync(
    pack,
    JSON.stringify({ season: '2027-fall', base_revision: 1, program_ids: ['csm-gcd', 'risd-gd'] }),
  )
  assert.equal(go('init', '--name', 'A', '--pack', pack).data.projects, 2)
  assert.equal(go('school', 'list', '--mine').data.length, 2)
  const initCtx = go('context').data
  assert.ok(initCtx.notes.some((n) => n.scope === 'all' && n.name === '通用信息.md' && existsSync(n.path)))
  writeFileSync(join(initCtx.folder, '申请', 'risd-gd', '网申草稿.md'), '# RISD 草稿\n')
  assert.ok(go('context').data.notes.some((n) => n.scope === 'risd-gd' && n.name === '网申草稿.md'))

  go('profile', 'set', 'major', 'Graphic', 'Design')
  assert.deepEqual(go('profile', 'show').data.fields, ['major'])
  assert.equal(go('profile', 'show').data.facts.major, 'Graphic Design')
  assert.equal(go('context').data.facts.major, 'Graphic Design')
  assert.equal(go('profile', 'show', 'major').data.major, 'Graphic Design')
  go('profile', 'forget', 'major')
  assert.deepEqual(go('profile', 'show').data.fields, [])

  const n = go('task', 'today').data[0]
  if (n) {
    go('task', 'done', n.project, n.id)
    assert(!go('task', 'today').data.some((x) => x.project === n.project && x.id === n.id))
    go('task', 'reopen', n.project, n.id)
  }

  go('school', 'add', 'yale-gd', 'aalto', 'antwerp-ma')
  assert.equal(go('status').data.length, 5)
  assert.ok(go('task', 'list').data.length > 5)
  const icsOut = join(tmp, 'deadlines.ics')
  const icsRes = go('task', 'ics', icsOut)
  assert.ok(icsRes.data.count > 5)
  assert.equal(icsRes.updatedAt, '2026-12-12')
  const icsText = readFileSync(icsOut, 'utf8')
  assert.match(icsText, /BEGIN:VCALENDAR/)
  assert.match(icsText, /SEQUENCE:\d+/)
  assert.match(icsText, /BEGIN:VALARM/)
  assert.match(icsText, /DTSTART;VALUE=DATE:20270105/)
  go('school', 'note', 'risd-gd', '已约张老师写推荐信')
  assert.equal(go('school', 'note', 'risd-gd').data.note, '已约张老师写推荐信')
  assert.equal(go('context').data.projects.find((p) => p.id === 'risd-gd').note, '已约张老师写推荐信')
  go('school', 'note', 'risd-gd', '')
  assert.equal(go('school', 'note', 'risd-gd').data.note, '')
  go('school', 'remove', 'yale-gd', 'aalto', 'antwerp-ma')
  assert.equal(go('status').data.length, 2)

  go('init', '--name', 'B')
  assert.equal(go('status').data.length, 0)
  assert.equal(go('status', '--profile', 'A').data.length, 2)
  assert.equal(go('doctor').data.projects, 66)

  fail('school', 'add', '../../bad')
  fail('init', '--name', '../bad')
  go('profile', 'use', 'A')
  assert.equal(go('status').data.length, 2)
})

test('材料客观检查与登记：CSM 28页超限、原件不改且错误不露路径', async (t) => {
  const { go, tmp } = workspace(t)
  go('init', '--name', 'M')
  go('school', 'add', 'csm-gcd')

  const file = join(tmp, 'PrivateFile.pdf')
  const doc = await PDFDocument.create()
  for (let i = 0; i < 28; i++) doc.addPage()
  const bytes = Buffer.from(await doc.save())
  writeFileSync(file, bytes)

  const checked = go('material', 'check', 'csm-gcd', file)
  assert.equal(checked.data.pages, 28)
  assert(checked.data.errors.some((e) => e.includes('25')))
  assert(!JSON.stringify(checked).includes('PrivateFile'))

  const added = go('material', 'add', 'csm-gcd', file)
  assert.equal(added.data.pages, 28)
  assert.deepEqual(readFileSync(file), bytes)

  const listed = go('material', 'list', 'csm-gcd')
  assert.equal(listed.data.length, 1)
  assert.equal(listed.data[0].name, 'PrivateFile.pdf')
  assert.equal(listed.data[0].path, file)
  assert.equal(listed.data[0].exists, true)
  const ctx = go('context').data
  assert.equal(ctx.materials[0].path, file)
  const csmCtx = ctx.projects.find((p) => p.id === 'csm-gcd')
  assert.equal(typeof csmCtx.events[0].past, 'boolean')

  assert.equal(go('material', 'remove', 'csm-gcd', file).data.removed, 1)
  assert.equal(go('material', 'list', 'csm-gcd').data.length, 0)
})

test('简单进度记录：RISD 多阶段回执与普通项目单步确认', (t) => {
  const { go, fail, tmp } = workspace(t)
  go('init', '--name', 'M')
  go('school', 'add', 'risd-gd', 'yale-gd')

  const app = (id, verb, ...a) => go('apply', verb, id, ...a).data
  const f = join(tmp, 'receipt.txt')
  writeFileSync(f, 'simulated-web-application')

  // RISD multi-step flow: confirm before start should guide to apply start via hint
  const earlyConfirm = fail('apply', 'confirm', 'risd-gd', 'application', '--file', f)
  assert.match(earlyConfirm.hint || '', /apply start/)
  app('risd-gd', 'start')
  app('risd-gd', 'uncertain')
  assert.equal(app('risd-gd', 'resume').stage, '结果待核实')
  app('risd-gd', 'confirm', 'application', '--file', f)
  assert.equal(app('risd-gd', 'resume').stage, '等待申请编号')
  fail('risd-gd', 'confirm', 'application', '--file', f)
  app('risd-gd', 'confirm', 'id')
  fail('apply', 'confirm', 'risd-gd', 'portfolio', '--file', f)
  writeFileSync(f, 'simulated-portfolio')
  app('risd-gd', 'confirm', 'portfolio', '--file', f)
  assert.equal(app('risd-gd', 'resume').stage, '已提交')

  // Generic project simple progress
  assert.equal(app('yale-gd', 'start').stage, '网申进行中')
  assert.equal(app('yale-gd', 'uncertain').stage, '结果待核实')
  assert.equal(app('yale-gd', 'confirm').stage, '已提交')
  assert(existsSync(join(tmp, '.class-tao', 'workspace.db')))
})

test('轻量更新提醒：发现远端新版时返回提示，离线及并发只读不阻塞', async (t) => {
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.url === '/package.json') res.end(JSON.stringify({ version: '0.2.10' }))
    else if (req.url === '/data/catalog.json') res.end(JSON.stringify({ revision: 9999999999 }))
    else {
      res.statusCode = 404
      res.end('{}')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  t.after(() => server.close())

  const tmp = mkdtempSync(join(tmpdir(), 'taotest-'))
  t.after(() => rmSync(tmp, { force: true, recursive: true }))
  const env = { ...process.env, HOME: tmp, TAO_HOME: join(tmp, '.class-tao'), TAO_UPDATE_URL: `http://127.0.0.1:${port}` }
  const runAsync = async (...args) => {
    const { stdout } = await execFileAsync(process.execPath, ['dist/tao.cjs', ...args, '--json'], { env, encoding: 'utf8' })
    return JSON.parse(stdout)
  }

  await runAsync('init', '--name', 'U')
  const [c1, s1] = await Promise.all([runAsync('context'), runAsync('status')])
  assert.equal(c1.ok, true)
  assert.equal(s1.ok, true)
  assert.equal(c1.update.available, true)
  const doc = await runAsync('doctor')
  assert.equal(doc.update.available, true)
  assert.equal(doc.update.remoteVersion, '0.2.10')
  assert.equal(doc.update.remoteRevision, 9999999999)
  assert.match(doc.update.hint, /git pull/)

  // Close server to verify 24h cached notice works offline without blocking
  await new Promise((resolve) => server.close(resolve))
  const st = await runAsync('status')
  assert.equal(st.ok, true)
  assert.equal(st.update.available, true)
})
