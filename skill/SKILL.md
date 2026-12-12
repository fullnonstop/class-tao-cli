---
name: class-tao
description: Class TAO 2027 Fall 艺术留学申请本地 CLI 技能，适用于 Codex、Antigravity、Claude Code 等支持终端的 Agent，覆盖查校选校、文件整理与检查、网申协助、提醒配置与作品集/文书/面试辅导。
---
# Class TAO CLI

通过本机 `tao`（或仓库内 `node dist/tao.cjs`）调用，优先加 `--json`。首次使用先运行 `tao help --json` 与 `tao context --json`（跳过 `past: true` 的过期节点）。

## 定位与职责
- **CLI 是快速路由与本地记账底座**：提供 66 所 2027 Fall 项目底稿（含 `updatedAt` 修订日期与官方 `url`）、本地档案、材料客观检查（格式/大小/PDF 页数）、简单进度与 `.ics` 日历导出。
- **Agent 主导判断与全周期辅导**：查校对比、作品集诊断、文书/面试辅导、官网核查、浏览器填表与提醒渠道配置。
- **学生本人把关高风险动作**：首次注册设密码（推荐存进日常 Chrome 方便自动填充）、验证码、缴费、限传一次的文件上传与最终点击 Submit；绝不把明文密码记进 CLI 或备注。

## 首次使用（安装闭环与 Onboarding 3 步）
0. **安装闭环（防新会话失忆）**：克隆并 `npm ci && npm run build` 后，若环境允许优先尝试 `npm link` 让全局 `tao` 可用；如当前 Agent 支持全局 Skill 目录，顺手将本 `skill/` 目录链接或复制到全局技能目录（跨目录新开会话也能自动识别）。
1. **一步建档**：学生拖入个人选校包（如 `小林.json`）时，直接用文件名作本地称呼执行 `tao init --name 称呼 --pack 文件 --json`，紧接着跑 `tao task list --json` 告知最近 2 个紧迫截止与撞车预警；若学生暂无选校包，直接问称呼和意向学校再 `tao init --name 称呼` + `tao school add`。
2. **轻量建画像**：先问 1 个最核心的问题（目前最卡作品集、语言还是文书？），随着对话把学生确认过的背景、推荐人与常用信息沉淀到 `~/Documents/ClassTAO/<称呼>/个人资料/通用信息.md`，不要一次盘问十几个问题。
3. **配置提醒渠道**：主动检查你当前 Agent 环境可用的日历/提醒/邮件工具（如 Google Calendar、Outlook、Apple 日历、飞书日历、内置定时任务），向学生推荐最顺手的一种；也可直接运行 `tao task ics` 导出 `.ics` 文件，双击导入任意手机/电脑日历。

## 数据源头与 66 所之外的学校
- **底稿不是最终权威**：日常对比直接用 CLI 底稿；遇到 `待核`、`日期未定`、`上季参考`，或**距截止 ≤14 天准备正式提交前**，必须打开 `url` 核对官网当季原文，并将核查结论记进 `tao school note`。汇报截止时，仅有当地日期的绝不编造具体时刻。
- **想看 66 所之外的学校**：不要被本地目录框死，直接用联网/浏览器查阅目标校官网；学生想持续跟进时，顺手记入 `个人资料/补充院校.md`。

## 按需展开参考（进入对应场景再读，相对本文件同级目录）
- **本地文件整理、长期记忆、作品集/文书/认证/面试辅导** → 读取 `references/materials-and-memory.md`
- **官网核查、Chrome 网申登录接力、跨 Agent 提醒渠道发现** → 读取 `references/portal-and-reminders.md`

## 更新机制
若命令 JSON 返回 `update.available: true`，主动询问学生是否现在更新；获同意后在仓库目录执行 `git pull && npm run build`（有依赖变化再跑 `npm ci`）。若已选学校的截止日期有变更，顺手提醒学生重新导出一次 `tao task ics` 覆盖更新手机日历。
