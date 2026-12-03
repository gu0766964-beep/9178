#!/usr/bin/env bash
# 接手发版用的一键链：恢复密钥 → 校验身份 → 冒烟自测 → 打包 → 复核成品。
# 只要机器上有 KEYSTORE_PASS，这一条命令就能产出「可覆盖安装」的新包。
#
#   KEYSTORE_PASS=*** ./tools/ship.sh                  # 只出包（本地 dist/）
#   KEYSTORE_PASS=*** ./tools/ship.sh --smoke          # 出包前跑 node 无头自测
#   KEYSTORE_PASS=*** ./tools/ship.sh --publish --add "新增 X" --fix "修复 Y"
#   ./tools/ship.sh --no-key-check                     # 明知密钥不对也要出包（仅测试）
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$HERE"

SMOKE=0; PUBLISH=0; KEYCHECK=1; REST=()
while [ $# -gt 0 ]; do
  case "$1" in
    --smoke) SMOKE=1 ;;
    --publish) PUBLISH=1 ;;
    --no-key-check) KEYCHECK=0 ;;
    *) REST+=("$1") ;;
  esac
  shift
done

echo "== 1/6 签名密钥 =="
if [ ! -f debug.keystore ]; then
  if [ -z "${KEYSTORE_PASS:-}" ]; then
    echo "缺少 debug.keystore，且没有 KEYSTORE_PASS。"
    echo "  KEYSTORE_PASS=<口令> $0   # 从 signing/debug.keystore.enc 恢复"
    exit 2
  fi
  KEYSTORE_PASS="$KEYSTORE_PASS" ./tools/keystore_restore.sh "$KEYSTORE_PASS"
fi
if [ "$KEYCHECK" = 1 ]; then
  ./tools/verify_keystore.sh debug.keystore
else
  echo "!! 已跳过密钥身份校验（--no-key-check）—— 产物只能当测试包"
fi

if [ "$SMOKE" = 1 ]; then
  echo "== 2/6 无头自测 =="
  node tools/test_sim.js | tail -12
else
  echo "== 2/6 无头自测：跳过（--smoke 开启）=="
fi

echo "== 3/6 打包 =="
python3 tools/build_apk.py | tail -8

# apksigner 会用「当前时间」重写 zip 条目时间戳，同一份源码两次构建的 sha256
# 必然不同；所以清单里的 apkSha256 只能在**最终产物**出来后回填，且回填后不许再打包。
echo "== 4/6 回填清单（apkSize / apkSha256）=="
APK=$(ls -t dist/*.apk | head -1)
python3 tools/gen_manifest.py --no-bump --apk "$APK" | tail -2

echo "== 5/6 成品审计 =="
python3 tools/key_audit.py "$APK"

echo "== 6/6 摘要 =="
echo "产物 : $APK"
echo "大小 : $(stat -c%s "$APK") bytes"
echo "SHA-256: $(sha256sum "$APK" | awk '{print $1}')"

if [ "$PUBLISH" = 1 ]; then
  echo
  echo "== 发版（release.py）=="
  python3 tools/release.py "${REST[@]}"
else
  echo
  echo "要发布: python3 tools/release.py ${REST[*]:-}"
fi
