# 安装后自检清单

装完 `./install.sh` 并执行 `pnpm install` 之后，按下面顺序核对。

## 1. 仓库完整性

```bash
find . -type f -not -path './.git/*' | wc -l       # 应为 1832 左右
sha256sum "02-Purge安装包/dsh-purge-community-1.7.26.tgz"
# 期望 a72948e4bec4a8428cc64112bbb82e25c7a6007be06f172d55153284ae9f017d
python3 -c "import json;print(json.load(open('01-Purge插件本体/dsh-purge-community/package.json'))['version'])"
# 期望 1.7.26
```

## 2. profile 依赖已改写

```bash
python3 -c "
import json
d=json.load(open('$HOME/.dsh/profiles/desktop/package.json'))
for k,v in d['dependencies'].items(): print(k,'=',v)
"
```

期望四条都指向 `<profile>/purge-pkgs/`：

```
dsh-purge-community      = file:<profile>/purge-pkgs/dsh-purge-community-1.7.26.tgz
@local/dsh-pentest-kit   = link:<profile>/purge-pkgs/dsh-pentest-kit
dsh-breeze-voice         = link:<profile>/purge-pkgs/dsh-breeze-voice
dsh-qwen-studio          = link:<profile>/purge-pkgs/dsh-qwen-studio
```

若仍是 `C:/Users/...` 或 `link:/...` 指向不存在的目录 → 重跑 `./install.sh`。

## 3. purge-pkgs 内容齐全

```bash
ls ~/.dsh/profiles/desktop/purge-pkgs/
# 期望看到：
#   DSH-Spicy-009a159.zip
#   dsh-breeze-voice/
#   dsh-breeze-voice-45b1ac4.zip
#   dsh-pentest-kit/
#   dsh-purge-community-1.7.26.tgz
#   dsh-qwen-studio/
```

## 4. 注入文件与预设到位

```bash
ls ~/.dsh/profiles/desktop/prompt-inject.md
ls ~/.dsh/profiles/desktop/.agent-presets/
# 期望 redteam/  unrestricted/ 两个目录
```

## 5. bundle 列表包含 purge

```bash
python3 -c "
import json;print(json.load(open('$HOME/.dsh/profiles/desktop/package.json'))['dsh']['profile']['bundles'])"
```

期望列表里出现 `dsh-purge-community`、`dsh-breeze-voice`、`dsh-qwen-studio`、`@local/dsh-pentest-kit`。

## 6. 启动确认

重启 DSH → 插件面板出现 **Purge（盾牌图标）** 即成功。

## 7. 出问题时

| 现象 | 原因 | 处置 |
|---|---|---|
| `pnpm install` 报找不到包 | dependencies 路径没改 | 重跑 `./install.sh <profile>` |
| 插件面板没有 Purge | bundle 列表缺项 | 检查第 5 步；缺就手工加进 `dsh.profile.bundles` |
| 宿主补丁报冲突 | 目标机 DSH 版本不同 | 删除 `~/.dsh/dsh-purge/applied.json` 让插件重新自检 |
| 想回滚 | — | 按 `03-Purge运行态/dsh-purge-community/backups/` 里的相对路径覆盖回 DSH 安装目录 |

## 8. 备份回退

`install.sh` 改 `package.json` 前会留一份 `package.json.bak-purge-install`，要还原直接覆盖回去。
