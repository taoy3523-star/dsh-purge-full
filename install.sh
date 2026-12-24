#!/bin/sh
# install.sh — 把本仓库的 dsh-purge 1.7.26 装进本机 DSH profile
#
# 用法：
#   ./install.sh                 自动探测 DSH profile 目录
#   ./install.sh /path/to/profile  指定 profile 目录（例如 ~/.dsh/profiles/desktop）
#   ./install.sh --dry-run       只打印将要做什么
#
# 做的事情：
#   1. 校验仓库完整性（文件数 + 关键包 SHA256）
#   2. 把 02-Purge安装包/*.tgz 与 04-配套插件包/*.zip 拷进 profile 的 purge-pkgs
#   3. 生成 profile/package.json 里指向本仓库相对路径的 dependencies
#   4. 拷贝注入文件与预设（可选，见 --no-inject）
#   5. 提示 pnpm install

set -e

REPO_DIR=$(cd "$(dirname "$0")" && pwd)
DRY=0
NO_INJECT=0
PROFILE=""

for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --no-inject) NO_INJECT=1 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) PROFILE="$a" ;;
  esac
done

say() { printf '%s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# ---------- 1. 完整性校验 ----------
say "== 1/5 校验仓库完整性 =="
COUNT=$(find "$REPO_DIR" -type f -not -path '*/.git/*' | wc -l | tr -d ' ')
say "  文件数: $COUNT"
[ "$COUNT" -gt 1800 ] || die "文件数异常（应为 ~1830），包体可能不完整"

TGZ="$REPO_DIR/02-Purge安装包/dsh-purge-community-1.7.26.tgz"
[ -f "$TGZ" ] || die "缺少 $TGZ"
if command -v sha256sum >/dev/null 2>&1; then
  H=$(sha256sum "$TGZ" | cut -d' ' -f1)
  WANT=a72948e4bec4a8428cc64112bbb82e25c7a6007be06f172d55153284ae9f017d
  [ "$H" = "$WANT" ] || die "SHA256 不匹配: $H != $WANT"
  say "  关键包 SHA256 OK"
fi

VER=$(python3 -c "import json;print(json.load(open('$REPO_DIR/01-Purge插件本体/dsh-purge-community/package.json'))['version'])" 2>/dev/null || echo "?")
say "  插件版本: $VER"

# ---------- 2. 定位 profile ----------
say "== 2/5 定位 DSH profile =="
if [ -z "$PROFILE" ]; then
  for c in "$HOME/.dsh/profiles/desktop" "$HOME/.dsh/profiles/default" "$HOME/.dsh"; do
    [ -f "$c/package.json" ] && PROFILE="$c" && break
  done
fi
[ -n "$PROFILE" ] || die "找不到 DSH profile，请指定: ./install.sh ~/.dsh/profiles/desktop"
[ -f "$PROFILE/package.json" ] || die "$PROFILE/package.json 不存在"
say "  profile: $PROFILE"

PKGS="$PROFILE/purge-pkgs"
[ "$DRY" = 1 ] && say "  [dry-run] 将创建 $PKGS"

# ---------- 3. 拷安装包 ----------
say "== 3/5 拷贝安装包到 $PKGS =="
if [ "$DRY" = 0 ]; then
  mkdir -p "$PKGS"
  cp -f "$TGZ" "$PKGS/" 2>/dev/null || true
  cp -f "$REPO_DIR/04-配套插件包/"*.zip "$PKGS/" 2>/dev/null || true
  cp -f "$REPO_DIR/04-配套插件包/dsh-purge-community-1.7.26.tgz" "$PKGS/" 2>/dev/null || true
  # 已装配套插件实体（dependencies 里 link: 指向它们）
  for e in dsh-breeze-voice dsh-qwen-studio dsh-pentest-kit; do
    [ -d "$REPO_DIR/05-已装配套插件实体/$e" ] && cp -rf "$REPO_DIR/05-已装配套插件实体/$e" "$PKGS/" 2>/dev/null || true
  done
  say "  已拷: $(ls "$PKGS" | tr '\n' ' ')"
else
  say "  [dry-run] 将拷贝: 安装包 + zip + 已装配套插件实体（dsh-breeze-voice/dsh-qwen-studio/dsh-pentest-kit）"
fi

# ---------- 4. 生成 dependencies ----------
say "== 4/5 改写 profile/package.json 的 dependencies =="
python3 - "$PROFILE/package.json" "$PKGS" "$DRY" <<'PY'
import json, sys, os, shutil

pkg_path, pkgs, dry = sys.argv[1], sys.argv[2], sys.argv[3] == "1"
d = json.load(open(pkg_path, encoding="utf-8"))
deps = d.setdefault("dependencies", {})

want = {
    "dsh-purge-community": f"file:{pkgs}/dsh-purge-community-1.7.26.tgz",
    "@local/dsh-pentest-kit": f"link:{pkgs}/dsh-pentest-kit",
    "dsh-breeze-voice": f"link:{pkgs}/dsh-breeze-voice",
    "dsh-qwen-studio": f"link:{pkgs}/dsh-qwen-studio",
}
changed = []
for k, v in want.items():
    if deps.get(k) != v:
        deps[k] = v
        changed.append(k)

if dry:
    print("  [dry-run] 将改写:", ", ".join(changed) if changed else "(无需改变)")
else:
    if changed:
        shutil.copy(pkg_path, pkg_path + ".bak-purge-install")
        json.dump(d, open(pkg_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("  已改写:", ", ".join(changed) if changed else "(无需改变)")
PY

# ---------- 5. 注入文件 ----------
if [ "$NO_INJECT" = 0 ]; then
  say "== 5/5 拷贝注入文件与预设 =="
  if [ "$DRY" = 0 ]; then
    cp -f "$REPO_DIR/07-注入文件/prompt-inject.md" "$PROFILE/prompt-inject.md" 2>/dev/null || true
    mkdir -p "$PROFILE/.agent-presets"
    cp -r "$REPO_DIR/07-注入文件/.agent-presets/." "$PROFILE/.agent-presets/" 2>/dev/null || true
    say "  已拷: prompt-inject.md、.agent-presets/{redteam,unrestricted}"
  else
    say "  [dry-run] 将拷贝 prompt-inject.md 与 .agent-presets/"
  fi
else
  say "== 5/5 跳过注入文件（--no-inject）=="
fi

say ""
say "完成。下一步："
say "  cd \"$PROFILE\" && pnpm install --lockfile-only=false"
say "  # 重启 DSH，插件面板出现 Purge（盾牌图标）即成功"
