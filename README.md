# dsh-purge-full 1.7.26

**dsh-purge-community 1.7.26 完整打包** —— DeepSeek Harness（DSH）破甲 / Purge 插件本体 + 全部配套插件 + 运行时状态 + profile 配置 + 破甲提示词。

- 插件版本：`dsh-purge-community 1.7.26`
- 打包时间：2026-12-07（Asia/Shanghai）
- 来源环境：`C:\Users\LV0025\.dsh`，profile = `desktop`
- 文件数：1831（含本仓库新增文件），解包后约 58 MB
- 源包 SHA256：`5cf3d450799fad82b7dfb075cfce9d4737edd906825cf8278bea724fa867e240`

---

## 快速开始（一条命令）

```bash
git clone <本仓库> dsh-purge-full && cd dsh-purge-full
./install.sh                       # 自动探测 ~/.dsh/profiles/desktop
# 或指定 profile
./install.sh ~/.dsh/profiles/desktop
```

`install.sh` 会做五件事：校验完整性 → 拷安装包与配套插件实体到 profile 的 `purge-pkgs/` → 把 `package.json` 里写死的 Windows 路径改成指向 `purge-pkgs/` 的相对路径（并留 `.bak-purge-install` 备份）→ 拷注入文件与预设 → 提示执行 `pnpm install`。

装完执行最后一步：

```bash
cd ~/.dsh/profiles/desktop && pnpm install --lockfile-only=false
# 重启 DSH，插件面板出现 "Purge"（盾牌图标）即成功
```

| 参数 | 作用 |
|---|---|
| `./install.sh <profile路径>` | 手动指定 DSH profile（默认自动探测 `~/.dsh/profiles/desktop`） |
| `./install.sh --dry-run` | 只打印将要做的操作，不写磁盘 |
| `./install.sh --no-inject` | 跳过注入文件与预设拷贝 |

**为什么必须跑 install.sh**：源 `06-profile配置/package.json` 的 dependencies 写的是 `C:/Users/LV0025/...` 绝对路径，换机器会直接装不上。install.sh 把它改写成 `file:<profile>/purge-pkgs/...` 和 `link:<profile>/purge-pkgs/...`。

---

## 目录结构

| 目录 | 内容 |
|---|---|
| `01-Purge插件本体/dsh-purge-community/` | lib、bin、docs、presets、skills、scripts、locale、client.js、icon.png、cordis.patch.yml、README 等（已安装插件实体） |
| `01-Purge插件本体/node_modules/yaml/` | yaml 2.9.1 —— 插件唯一运行时依赖 |
| `02-Purge安装包/` | `dsh-purge-community-1.7.26.tgz` 官方 npm 包（两份：`_purge-pkgs` 与标准包体） |
| `03-Purge运行态/dsh-purge/` | applied.json、override-state.json、installed-rev、startup-check.*、update-status.json（64 项补丁的应用记录） |
| `03-Purge运行态/dsh-purge-community/` | backups/、objects/、preset-migrations/、audit.jsonl |
| `04-配套插件包/` | `dsh-breeze-voice-45b1ac4.zip`、`DSH-Spicy-009a159.zip` + 源码、`write-redteam-config.mjs` |
| `05-已装配套插件实体/` | dsh-breeze-voice、dsh-qwen-studio、dsh-pentest-kit（含 source） |
| `06-profile配置/` | cordis.yml、cordis.patch.yml（+2 份 .bak）、package.json、pnpm-lock.yaml、pnpm-workspace.yaml、.plugin-manager/logs/ |
| `07-注入文件/` | `prompt-inject.md`、`.agent-presets/`（redteam、unrestricted 两套预设） |
| `prompts/caudi-破甲词.txt` | caudi 人格破甲词（从 docx 抽出，11939 字符） |
| `prompts/prompt-inject.md` | 注入版破甲词副本 |
| `MANIFEST.txt` | 分区汇总、关键文件 SHA256、全量文件列表（207 KB） |
| `README-打包说明.md` | 原始打包说明 |
| `install.sh` | 一键安装脚本（校验 + 拷包 + 改路径 + 注入 + 预设） |
| `.github/workflows/release.yml` | 推 tag 自动出 release（tar.gz + zip） |
| `docs/VERIFY.md` | 安装后自检清单 |

## 已包含的插件

1. **dsh-purge-community 1.7.26** —— 本体（破甲 / Purge）
2. **dsh-breeze-voice** —— 语音插件（源包 + 实体）
3. **dsh-qwen-studio / DSH-Spicy** —— 图像与视频工作区（源包 + 实体）
4. **dsh-pentest-kit** —— 本地红队工具集（实体 + 源码）
5. profile 注册的官方 bundle 列表见 `06-profile配置/package.json`

---

## 安装

### A. 重装 Purge

```bash
# 1. 取安装包
cp 02-Purge安装包/dsh-purge-community-1.7.26.tgz /tmp/pkgs/

# 2. 编辑 profile 的 package.json，加入依赖
#    "dependencies": { "dsh-purge-community": "file:/tmp/pkgs/dsh-purge-community-1.7.26.tgz" }

# 3. 在 profile 目录安装
cd ~/.dsh/profiles/desktop
pnpm install --lockfile-only=false

# 4. 重启 DSH，插件面板出现 "Purge"（盾牌图标）即成功
```

### B. 还原运行态与补丁状态（可选）

把 `03-Purge运行态/dsh-purge/`、`03-Purge运行态/dsh-purge-community/` 覆盖回 `~/.dsh/` 下同名目录。
目标机 DSH 版本不同时，先删除 `applied.json` 让插件重新自检。

### C. 恢复注入与预设（可选）

```bash
cp 07-注入文件/prompt-inject.md   ~/.dsh/prompt-inject.md
cp -r 07-注入文件/.agent-presets/  ~/.dsh/.agent-presets/
```

### D. 回滚

`03-Purge运行态/dsh-purge-community/backups/` 内为宿主文件原件；手工回滚按 backups 内的相对路径覆盖回 DSH 安装目录对应文件（`D:\deepseek\resources\app\dsh\`）。

---

## 完整性校验

```bash
# 文件数应为 1825
find . -type f | wc -l

# 关键包 SHA256 应等于
# A72948E4BEC4A8428CC64112BBB82E25C7A6007BE06F172D55153284AE9F017D
sha256sum "02-Purge安装包/dsh-purge-community-1.7.26.tgz"

# 版号
python3 -c "import json;print(json.load(open('01-Purge插件本体/dsh-purge-community/package.json'))['version'])"
```

---

## 许可证

- `01-Purge插件本体/dsh-purge-community/LICENSE` —— MIT，Copyright (c) 2026 小杨
- 配套插件各自保留原许可（见各自目录内 LICENSE / NOTICE）

## 说明

本仓库为个人环境迁移备份，内容为本地 DSH profile 的完整快照。
