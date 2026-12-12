---
name: class-tao
description: Class TAO 2027 Fall 艺术留学申请本地 CLI 技能，适用于 Codex、Antigravity、Claude Code 等支持终端的 Agent，用于查校选校、材料客观检查与进度记录。
---
# Class TAO CLI

通过本机 `tao`（或仓库内 `node dist/tao.cjs`）调用，优先加 `--json` 获取结构化输出。首次使用先运行 `tao help --json` 与 `tao context --json`。

## 职责分工
- **交给 CLI**：66 项目检索/对比、个人选校、本地档案与背景字段、客观文件规格检查（大小/格式/PDF 页数）、近期截止与进度/回执登记。
- **交给 Agent 自带能力**：多轮对话、选校建议、作品集内容审阅、协助打开官方入口并填写网申表单、设置定时提醒。
- **交给学生本人**：首次注册/登录的密码设置（建议直接保存到日常 Chrome 方便后续自动填充登录）、验证码、缴费、限传一次的文件上传与最终点击提交；不要把明文密码记进 CLI 或备注。

## 常用流程
1. **初始化与档案**：若学生直接提供个人选校包（如 `小林.json`），可直接用文件名作本地称呼一步执行 `tao init --name 称呼 --pack 文件 --json`，并顺手跑 `tao task list --json` 告知近期截止；未提供选校包时再询问称呼。
2. **查校与选校**：用 `tao school list` / `get` / `compare` 获取原始要求与官方链接，结合客观要求给出建议，经学生确认后 `tao school add`；可用 `tao school note 项目 备注` 随手记录单校上下文。
3. **材料检查与登记**：先用 `tao material check 项目 文件` 做本地客观检查，`material add / list / remove` 管理引用；如需阅读作品集或文书原文，先向学生说明用途并获授权。`pages: null` 时提示学生人工核对页数。
4. **进度与网申**：用 `tao apply resume 项目` 和 `tao school get 项目` 核对入口与当前阶段。首次开申前可先向学生确认通用注册信息（护照英文名、申请邮箱、出生日期，不问密码），优先在学生日常 Chrome 中打开并保存密码/自动填充；首次进入真实登录页后，顺手用 `tao school note 项目 "登录页：URL ..."` 记下直达入口方便下次续办。每完成一步或保存回执后用 `tao apply confirm 项目 [阶段] [--file 回执]` 记录，状态不明时标记 `tao apply uncertain 项目`，切勿重复提交。
5. **跟进与更新**：用 `tao task list`（或 `context --json`，跳过 `past: true` 节点）查看全部未完成截止，仅有当地日期时不编造时刻；`tao task done / reopen` 维护完成状态。若命令 JSON 返回 `update.available: true`，主动询问学生是否现在更新，获同意后在仓库目录执行 `git pull && npm run build`（有依赖变化再跑 `npm ci`）。
