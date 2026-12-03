#!/usr/bin/env bash
# 校验候选 keystore 是不是线上版本的那把签名密钥。
#
#   ./tools/verify_keystore.sh debug.keystore [storepass]
#   KEYSTORE_PASS=<口令> ./tools/verify_keystore.sh debug.keystore
#   ./tools/verify_keystore.sh --legacy <旧密钥路径>      # 校验已被换下的旧钥匙（legacy[0]）
#   ./tools/verify_keystore.sh --list                     # 打印仓库已知的全部密钥指纹
#
# 指纹与口令写法全部来自 signing/expected-key.json（唯一事实来源），不是写死在本脚本里。
# 口令字段写成 env:KEYSTORE_PASS 表示「运行时从环境变量取」，仓库里不存口令。
# 退出码: 0=MATCH 1=NOT_MATCH 2=用法/文件/口令问题
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SPEC="$HERE/signing/expected-key.json"
JAVA_HOME_DEFAULT=/root/projects/.sdk/amazon-corretto-17.0.21.0.11-linux-aarch64
KEYTOOL="${KEYTOOL:-$JAVA_HOME_DEFAULT/bin/keytool}"

if [ ! -x "$KEYTOOL" ]; then
  echo "NOT_MATCH 找不到 keytool: $KEYTOOL（可用 KEYTOOL=/path/to/keytool 覆盖）"; exit 2
fi
if [ ! -f "$SPEC" ]; then
  echo "NOT_MATCH 缺少 $SPEC"; exit 2
fi

read_spec() { # $1 = current | legacy
  python3 - "$SPEC" "$1" <<'PYEOF'
import json, os, sys
d = json.load(open(sys.argv[1], encoding='utf-8'))

def pw(v):
    # 口令写法：字面值，或 env:NAME（运行时从环境变量取，仓库里不存口令）
    v = str(v or '')
    return os.environ.get(v[4:].strip(), '') if v.startswith('env:') else v

if sys.argv[2] == 'current':
    c = d['current']
    print(c['sha256']); print(c['serial']); print(c.get('alias') or 'androiddebugkey'); print(pw(c.get('storepass')))
else:
    l = d['legacy'][0]
    print(l['sha256']); print(l['serial']); print(l.get('alias') or 'androiddebugkey'); print(pw(l.get('storepass')))
PYEOF
}

if [ "${1:---x}" = "--list" ]; then
  python3 - "$SPEC" <<'PYEOF'
import json, sys
d = json.load(open(sys.argv[1], encoding='utf-8'))
c = d['current']
print('current (>= %s, 线上)     : %s  serial=%s' % (c['valid_from_version'], c['sha256'], c['serial']))
print('                          备份: %s' % c.get('backup'))
for l in d['legacy']:
    print('legacy  (%s..%s, %s): %s  serial=%s'
          % (l.get('valid_from_version') or '?', l['valid_until_version'], l['status'], l['sha256'], l['serial']))
PYEOF
  exit 0
fi

MODE=current
if [ "${1:---x}" = "--legacy" ]; then MODE=legacy; shift; fi

KS="${1:?用法: verify_keystore.sh [--legacy] <keystore路径> [storepass]}"
SPECS=$(read_spec "$MODE")
EXPECT_SHA256=$(echo "$SPECS" | sed -n 1p)
EXPECT_SERIAL=$(echo "$SPECS" | sed -n 2p)
EXPECT_ALIAS=$(echo "$SPECS" | sed -n 3p)
PASS="${2:-$(echo "$SPECS" | sed -n 4p)}"

if [ ! -f "$KS" ]; then echo "NOT_MATCH 文件不存在: $KS"; exit 2; fi
if [ -z "$PASS" ]; then
  echo "NOT_MATCH 缺少口令：export KEYSTORE_PASS=<口令> 后再跑（口令见交付目录 KEYSTORE_PASS.txt）"; exit 2
fi

OUT=$("$KEYTOOL" -list -v -keystore "$KS" -storepass "$PASS" 2>&1)
if echo "$OUT" | grep -qi "password was incorrect\|failed\|error"; then
  echo "NOT_MATCH 口令错误或文件损坏（试过: $PASS）"; exit 2
fi

GOT_SHA=$(echo "$OUT" | grep -oE 'SHA256: [0-9A-Fa-f:]{95}' | head -1 | sed 's/SHA256: //')
GOT_SERIAL=$(echo "$OUT" | grep -oE 'Serial number: [0-9a-fA-Fx]+' | head -1 | sed 's/Serial number: //')
GOT_SUBJ=$(echo "$OUT" | grep -oE 'Owner: .*' | head -1 | sed 's/Owner: //')
ALIAS=$(echo "$OUT" | grep -oE 'Alias name: .*' | head -1 | sed 's/Alias name: //')

echo "文件      : $KS"
echo "别名      : $ALIAS   (期望 $EXPECT_ALIAS)"
echo "主体      : $GOT_SUBJ"
echo "SHA-256   : $GOT_SHA"
echo "期望 SHA  : $EXPECT_SHA256"
echo "序列号    : $GOT_SERIAL  (期望 $EXPECT_SERIAL)"
echo

if [ "$GOT_SHA" = "$EXPECT_SHA256" ]; then
  echo "MATCH ✓ 这就是线上签名密钥，可直接覆盖安装、存档保留"
  echo "下一步: KEYSTORE_PASS=<口令> python3 tools/build_apk.py"
  exit 0
fi

echo "NOT_MATCH ✗ 指纹不同 —— 用这把钥匙打的包无法覆盖安装（INSTALL_FAILED_UPDATE_INCOMPATIBLE）"
if [ "$MODE" = current ]; then
  echo "  已被换下的两把旧钥匙可加 --legacy 校验其中最近的一把；--list 列出全部指纹。"
fi
exit 1
