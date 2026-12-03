#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""审计一个 APK 的签名身份：本地文件或远程 URL（远程只按 HTTP Range 取几十 KB）。

  python3 tools/key_audit.py dist/survivor-2.5.37.apk
  python3 tools/key_audit.py https://github.com/OWNER/REPO/releases/download/vX/app.apk

输出: 证书 SHA-256 / 序列号 / 主体 / 有效期 / 签名方案，并与 signing/expected-key.json
比对，直接告诉你这个包能覆盖安装在哪一版之上。
"""
import hashlib
import os
import re
import struct
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC = os.path.join(ROOT, 'signing', 'expected-key.json')


def _curl(args, timeout=240):
    r = subprocess.run(['curl', '-sS', '-L', '--retry', '5', '--retry-delay', '2',
                        '--retry-all-errors', '--max-time', str(timeout)] + args,
                       capture_output=True)
    if r.returncode != 0:
        raise SystemExit('curl 失败 (%d): %s' % (r.returncode, r.stderr.decode()[:300]))
    return r.stdout


def remote_size(url):
    head = _curl(['-I', url]).decode('latin-1')
    n = 0
    for line in head.splitlines():
        if line.lower().startswith('content-length:'):
            n = int(line.split(':', 1)[1].strip())
    if not n:
        raise SystemExit('拿不到 Content-Length: %s' % url)
    return n


def remote_range(url, start, end):
    return _curl(['-r', '%d-%d' % (start, end), url])


def remote_entries(url, total):
    tail_n = min(total, 1 << 20)
    tail = remote_range(url, total - tail_n, total - 1)
    i = tail.rfind(b'PK\x05\x06')
    if i < 0:
        raise SystemExit('EOCD 未找到（不是 zip/APK？）')
    cd_size, cd_off = struct.unpack('<II', tail[i + 12:i + 20])
    cd = remote_range(url, cd_off, cd_off + cd_size - 1)
    out, p = {}, 0
    while p + 46 <= len(cd) and cd[p:p + 4] == b'PK\x01\x02':
        method, = struct.unpack('<H', cd[p + 10:p + 12])
        csize, = struct.unpack('<I', cd[p + 20:p + 24])
        nlen, elen, clen = struct.unpack('<HHH', cd[p + 28:p + 34])
        lho, = struct.unpack('<I', cd[p + 42:p + 46])
        name = cd[p + 46:p + 46 + nlen].decode('utf-8', 'replace')
        out[name] = (method, csize, lho)
        p += 46 + nlen + elen + clen
    return out


def read_remote_entry(url, method, csize, lho):
    head = remote_range(url, lho, lho + 4095)
    nlen, elen = struct.unpack('<HH', head[26:30])
    start = lho + 30 + nlen + elen
    data = remote_range(url, start, start + csize - 1)
    if method == 8:
        import zlib
        data = zlib.decompressobj(-15).decompress(data)
    return data


def local_sig_block(apk):
    with zipfile.ZipFile(apk) as z:
        cand = [n for n in z.namelist()
                if n.startswith('META-INF/') and n.upper().endswith(('.RSA', '.DSA', '.EC'))]
        if not cand:
            return None, z.namelist()
        return z.read(cand[0]), (z.namelist(), cand[0])


def certs_from_pkcs7(der):
    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, 'c.rsa')
        open(src, 'wb').write(der)
        pem = subprocess.run(['openssl', 'pkcs7', '-inform', 'DER', '-in', src,
                              '-print_certs', '-outform', 'PEM'],
                             capture_output=True, check=True).stdout
    import base64
    out = []
    for m in re.finditer(r'-----BEGIN CERTIFICATE-----(.*?)-----END CERTIFICATE-----', pem.decode(), re.S):
        d = base64.b64decode(''.join(m.group(1).split()))
        fp = ':'.join('%02X' % b for b in hashlib.sha256(d).digest())
        meta = subprocess.run(['openssl', 'x509', '-inform', 'DER', '-noout', '-subject',
                               '-serial', '-dates'], input=d, capture_output=True, check=True).stdout.decode()
        kv = {}
        for line in meta.splitlines():
            if '=' in line:
                k, v = line.split('=', 1)
                kv[k.strip()] = v.strip()
        out.append({'sha256': fp, 'serial': kv.get('serial', ''),
                    'subject': kv.get('subject', ''),
                    'not_before': kv.get('notBefore', ''), 'not_after': kv.get('notAfter', '')})
    return out


def load_spec():
    import json
    return json.load(open(SPEC, encoding='utf-8')) if os.path.isfile(SPEC) else None


def classify(fp, spec):
    if not spec:
        return '未知（缺少 signing/expected-key.json）'
    if fp.replace(':', '').upper() == spec['current']['sha256'].replace(':', '').upper():
        return 'current 线上签名（>= %s）→ 可覆盖安装所有 >= %s 的版本' % (
            spec['current']['valid_from_version'], spec['current']['valid_from_version'])
    for l in spec.get('legacy', []):
        if fp.replace(':', '').upper() == l['sha256'].replace(':', '').upper():
            return 'legacy 旧签名（<= %s，%s）→ 只能覆盖安装 <= %s 的设备，装新版必须卸载一次' % (
                l['valid_until_version'], l['status'], l['valid_until_version'])
    return '不属于本仓库任何已知密钥 → 与线上版本互斥，无法覆盖安装'


def main():
    if len(sys.argv) < 2:
        raise SystemExit('用法: key_audit.py <apk路径|https-apk-url> [...]')
    spec = load_spec()
    for target in sys.argv[1:]:
        print('== %s' % target)
        if target.startswith(('http://', 'https://')):
            total = remote_size(target)
            print('   远端大小: %d bytes' % total)
            ents = remote_entries(target, total)
            sigs = [n for n in ents if n.startswith('META-INF/') and n.upper().endswith(('.RSA', '.DSA', '.EC'))]
            if not sigs:
                print('   ✗ 没有 v1 签名块'); continue
            der = read_remote_entry(target, *ents[sigs[0]])
            print('   签名块: %s (%d bytes)' % (sigs[0], len(der)))
        else:
            if not os.path.isfile(target):
                print('   ✗ 文件不存在'); continue
            size = os.path.getsize(target)
            der, extra = local_sig_block(target)
            if not der:
                print('   ✗ 没有 v1 签名块（可能只做了 v2/v3）'); continue
            print('   大小: %d bytes  签名块: %s' % (size, extra[1]))
        for c in certs_from_pkcs7(der):
            print('   SHA-256 : %s' % c['sha256'])
            print('   serial  : %s' % c['serial'])
            print('   subject : %s' % c['subject'])
            print('   validity: %s ~ %s' % (c['not_before'], c['not_after']))
            print('   判定    : %s' % classify(c['sha256'], spec))
        print()


if __name__ == '__main__':
    main()
