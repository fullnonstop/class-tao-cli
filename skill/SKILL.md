---
name: class-tao
description: Class TAO 2027 Fall 艺术留学申请本地 CLI 技能，适用于 Codex、Antigravity、Claude Code 等支持终端的 Agent，用于查校选校、材料客观检查与进度记录。
---
# Class TAO CLI

通过本机 `tao`（或仓库内 `node dist/tao.cjs`）调用，优先加 `--json` 获取结构化输出。首次使用先运行 `tao help --json` 与 `tao context --json`。

## 职责分工
- **交给 CLI**：66 项目检索/对比、个人选校、本地档案与背景字段、客观文件规格检查（大小/格式/PDF 页数）、近期截止与进度/回执登记。
- **交给 Agent 自带能力**：多轮对话、选校建议、作品集内容审阅、用自带浏览器打开官方入口协助预填、设置定时提醒。
- **交给学生本人**：账号登录、密码、验证码、缴费、条款同意、限传一次的文件上传与最终点击提交。

## 常用流程
1. **初始化与档案**：无档案时询问本地称呼（可选申请目录和选校包），运行 `tao init --name 称呼 [--dir 目录] [--pack 文件] --json`。称呼仅用于区分本地档案。
2. **查校与选校**：用 `tao school list` / `get` / `compare` 获取原始要求与官方链接，结合客观要求给出建议，经学生确认后 `tao school add`；可用 `tao school note 项目 备注` 随手记录单校上下文。
3. **材料检查与登记**：先用 `tao material check 项目 文件` 做本地客观检查，`material add / list / remove` 管理引用；如需阅读作品集或文书原文，先向学生说明用途并获授权。`pages: null` 时提示学生人工核对页数。
4. **进度与网申**：用 `tao apply resume 项目` 和 `tao school get 项目` 核对入口与当前阶段；每完成一步或保存回执后用 `tao apply confirm 项目 [阶段] [--file 回执]` 记录，状态不明时标记 `tao apply uncertain 项目`，切勿重复提交。
5. **跟进与更新**：用 `tao task list`（或 `task today`）查看全部未完成节点，由 Agent 自主判断优先级与撞车提醒，`tao task done / reopen` 维护完成状态；数据或程序更新直接在仓库目录执行 `git pull && npm run build`。
