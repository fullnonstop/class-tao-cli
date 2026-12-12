# Class TAO CLI · 2027 Fall

面向艺术留学申请的极简本地 CLI，供 Codex、Antigravity、Claude Code 等任意支持终端的 Agent 直接调用，也可在终端手动使用。内置 66 个 2027 Fall 项目数据、个人选校、本地档案、材料客观检查与简单进度记录。

## 安装与更新（走 Git）

前置依赖：Node.js 22.14+ 与 Git。无需服务端账号、无需鉴权、无需额外浏览器驱动或 MCP 服务。

- **学生一句话安装**：把仓库 Git 链接发给自己的 Agent（如 Codex / Antigravity），说「帮我克隆并构建这个 Class TAO CLI，然后用它开始申请」即可。
- **手动安装**：
  ```bash
  git clone https://github.com/fullnonstop/class-tao-cli.git class-tao-cli
  cd class-tao-cli
  npm ci && npm run build
  # 可选：全局挂载 tao 命令，或直接运行 node dist/tao.cjs
  npm link
  ```
- **更新**：平时使用 `context` / `status` / `doctor` 时会自动检测 GitHub 新版；收到提示后在仓库目录执行 `git pull && npm run build`（如依赖变更再跑 `npm ci`）。维护者仅修改代码或 `skill/` 时，请同步递增 `package.json` 版本号以触发学生端更新提醒。

## 常用命令

所有命令支持 `--json`（供 Agent 解析）和 `--profile 称呼`（临时指定本地档案）：

```bash
tao help --json                                  # 查看命令与版本
tao init --name 小林 [--dir 目录] [--pack 选校包]   # 创建/切换本地档案，可导入选校包
tao status                                       # 查看选校、近期截止、缺件与进度
tao context --json                               # 输出当前档案与项目结构化上下文
tao school list [关键词] [--mine]                 # 搜索 66 个项目或仅看已选项目
tao school get risd-gd                           # 查看项目完整要求、截止与官方入口
tao school compare risd-gd csm-gcd               # 对比多个项目
tao school add risd-gd csm-gcd                   # 加入个人选校（remove 移出，import 导入包）
tao school note risd-gd "已联系导师写推荐信"      # 给单校记或清空（传空串）简短备注
tao profile list | use 称呼 | set 字段 值 | show [字段] | forget 字段
tao task list | today | done 项目 事项编号 | reopen 项目 事项编号 | ics [输出文件]
tao material check csm-gcd 作品集.pdf            # 客观检查扩展名、体积、PDF 页数
tao material add csm-gcd 作品集.pdf [--kind portfolio|cv|statement|transcript|language|other]
tao material list [项目]                          # 查看已登记材料引用及路径状态
tao material remove csm-gcd [作品集.pdf] [--kind 类型] # 移除已登记的材料引用
tao apply start 项目 | resume 项目 | uncertain 项目 | confirm 项目 [阶段] [--file 回执]
tao doctor                                       # 查看版本、目录修订号与本地状态
```

## 职责边界与技术说明

- **CLI 只做确定性本地数据与校验**：66 项目查询、个人选校、SQLite 本地档案（默认 `~/.class-tao/workspace.db`，可用 `TAO_HOME` 覆盖）、材料客观规格检查（`pdf-lib` 精确解析页数，大文件/损坏/加密 PDF 返回 `null` 不靠正则猜）、简单进度与回执副本归档。
- **Agent 负责智能与外部交互**：对话引导、选校推荐、作品集内容建议、用自带浏览器打开官网注册/登录/预填、定时提醒，全部交由调用方 Agent 自带能力处理；登录、支付、验证码与最终提交由学生本人确认完成。
- **隐私与数据**：姓名仅作本地档案称呼，不做鉴权；材料只存本地路径与摘要，不复制原件（仅提交回执会备份到项目申请目录），错误信息不暴露本机路径。

## 教师维护 66 项目数据

教师在仓库根目录使用个人飞书登录 `lark-cli`，只读导出 `data/catalog.json` 并提交推送到 Git，学生 `git pull` 即得最新目录：

```bash
python3 tools/teacher.py --base "$BASE" --table "$TABLE"
python3 tools/teacher.py --base "$BASE" --table "$TABLE" --write --private-packs "$HOME/Documents/ClassTAO-2027/个人选校包"
```

## 本地验证

```bash
npm test
```
