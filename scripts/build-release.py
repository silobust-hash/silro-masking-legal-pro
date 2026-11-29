#!/usr/bin/env python3
"""
실로마스킹 Legal Pro 배포 묶음 만들기.

  python3 scripts/build-release.py 2.3.0 --node-zip /path/node-v22.23.4-win-x64.zip

만드는 것 (dist/ 아래):
  silro-masking-v<판>.zip               일반 묶음 (macOS·Windows, Node.js는 따로 설치)
  silro-masking-v<판>-windows-x64.zip   Windows 묶음 (Node.js 실행 환경 포함)
  SHA256SUMS

규칙
  - git에 올라 있는 파일만 담는다 (작업 폴더의 빌드 부산물·사건 자료가 섞이지 않게).
    그래서 돌리기 전에 새 파일은 `git add` 해 둔다.
  - 파일 이름은 UTF-8(NFC)로 적는다. 맥에서 만든 묶음의 한글 이름이 Windows에서 깨지지 않게.
  - 일반 묶음에는 macOS 글자 인식 도우미를 만들어 넣는다 (Xcode 도구가 없는 맥에서도 쓰도록, 인텔·애플 실리콘 겸용).
  - Windows 묶음은 가림 엔진을 만들어진 상태(dist)로 넣고, 파일마다 SHA-256을 적은 목록을 넣는다.
    설치할 때 이 목록으로 파일을 검사하므로, 묶음을 만든 뒤 파일을 손으로 고치면 설치가 멈춘다.
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import unicodedata
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE_VERSION = 'v22.23.4'
NODE_ZIP_NAME = f'node-{NODE_VERSION}-win-x64.zip'
NODE_ZIP_SHA256 = 'cbc74b5e0982c9dbb41525fd8fb5dcd32fbee237863f7829072f4639a1ce5f20'
FIXED_TIME = (2026, 11, 29, 12, 0, 0)

# 일반 묶음에서 빼는 것
GENERAL_EXCLUDE_PREFIX = ('.github/', 'packaging/', 'openredaction-main/.github/')
GENERAL_EXCLUDE = {'.gitattributes'}

# Windows 묶음에 담는 openredaction-main 아래 파일 (시험·예제·원본 문서는 뺀다)
WIN_EXCLUDE_PREFIX = (
    'openredaction-main/.github/',
    'openredaction-main/docs/',
    'openredaction-main/examples/',
    'openredaction-main/scripts/',
    'openredaction-main/packages/core/tests/',
)
WIN_EXCLUDE = {
    'openredaction-main/.gitignore',
    'openredaction-main/CODE_OF_CONDUCT.md',
    'openredaction-main/CONTRIBUTING.md',
    'openredaction-main/README.md',
    'openredaction-main/turbo.json',
    'openredaction-main/packages/core/README.md',
    'openredaction-main/packages/core/vitest.config.ts',
    'openredaction-main/site/.gitignore',
}
# Windows 묶음 맨 위에 같이 넣는 문서
WIN_ROOT_DOCS = [
    'LICENSE', 'NOTICE.md', 'SECURITY.md', 'CHANGELOG.md', 'README.md',
    '실로마스킹_Legal_Pro_소개_및_사용설명서.md',
    '실로마스킹_Legal_Pro_소개_및_사용설명서.docx',
    '실로마스킹_Legal_Pro_소개_및_사용설명서.hwpx',
]


def nfc(s: str) -> str:
    return unicodedata.normalize('NFC', s)


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def run(cmd, cwd=None):
    print('  $', ' '.join(cmd))
    subprocess.run(cmd, cwd=cwd, check=True)


def tracked_files():
    out = subprocess.run(['git', '-C', ROOT, 'ls-files', '-z'], capture_output=True, check=True).stdout
    files = [x for x in out.decode('utf-8').split('\0') if x]
    return [f for f in files if os.path.isfile(os.path.join(ROOT, f))]


def add(zf: zipfile.ZipFile, arcname: str, data: bytes, mode: int = 0o644):
    info = zipfile.ZipInfo(nfc(arcname), date_time=FIXED_TIME)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.create_system = 3  # unix
    info.external_attr = (0o100000 | mode) << 16
    info.flag_bits |= 0x800  # 파일 이름이 UTF-8임을 표시
    zf.writestr(info, data)


def read(rel: str) -> bytes:
    with open(os.path.join(ROOT, rel), 'rb') as f:
        return f.read()


def mode_of(rel: str) -> int:
    return 0o755 if os.access(os.path.join(ROOT, rel), os.X_OK) else 0o644


def build_mac_binaries():
    """macOS 도우미·실행기를 인텔·애플 실리콘 겸용으로 만든다."""
    if sys.platform != 'darwin':
        print('  (macOS가 아니라 도우미를 만들지 않습니다. 일반 묶음에 글자 인식 도우미가 빠집니다)')
        return None
    arch = ['-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=12.0']
    helper = os.path.join(ROOT, 'scripts', 'silro-media-helper')
    run(['clang', '-O2', '-fobjc-arc', '-Wno-deprecated-declarations', *arch,
         '-framework', 'Foundation', '-framework', 'Vision', '-framework', 'AppKit', '-framework', 'PDFKit',
         '-framework', 'AVFoundation', '-framework', 'CoreMedia', '-framework', 'CoreGraphics',
         '-framework', 'ImageIO', '-framework', 'Speech',
         os.path.join(ROOT, 'scripts', 'silro-media-helper.m'), '-o', helper])
    launcher = os.path.join(ROOT, '실로마스킹 Legal Pro.app', 'Contents', 'MacOS', 'silro-launcher')
    run(['clang', '-O2', '-fobjc-arc', *arch, '-framework', 'Foundation', '-framework', 'AppKit',
         os.path.join(ROOT, 'scripts', 'silro-launcher.m'), '-o', launcher])
    return helper


def build_general(version: str, files, helper):
    out = os.path.join(ROOT, 'dist', f'silro-masking-v{version}.zip')
    count = 0
    with zipfile.ZipFile(out, 'w') as zf:
        for rel in sorted(files, key=nfc):
            n = nfc(rel)
            if n in GENERAL_EXCLUDE or n.startswith(GENERAL_EXCLUDE_PREFIX):
                continue
            add(zf, rel, read(rel), mode_of(rel))
            count += 1
        if helper and os.path.exists(helper):
            add(zf, 'scripts/silro-media-helper', read('scripts/silro-media-helper'), 0o755)
            count += 1
        # Finder가 앱 폴더에 전용 아이콘을 쓰게 하는 표시 파일 (내용 없음)
        add(zf, '실로마스킹 Legal Pro.app/Icon\r', b'', 0o644)
        count += 1
    print(f'  일반 묶음: {out} ({count}개 파일, {os.path.getsize(out) / 1e6:.1f} MB)')
    return out


def build_windows(version: str, files, node_zip: str):
    if sha256_file(node_zip) != NODE_ZIP_SHA256:
        raise SystemExit(f'Node.js 실행 환경 파일의 해시가 다릅니다: {node_zip}')
    core_dist = os.path.join(ROOT, 'openredaction-main', 'packages', 'core', 'dist')
    if not os.path.exists(os.path.join(core_dist, 'index.js')):
        raise SystemExit('가림 엔진이 만들어져 있지 않습니다. openredaction-main/packages/core 에서 npm run build 를 먼저 돌리세요.')

    entries = {}  # 묶음 안 경로 -> (bytes, mode)
    for rel in files:
        n = nfc(rel)
        if not n.startswith('openredaction-main/'):
            continue
        if n in WIN_EXCLUDE or n.startswith(WIN_EXCLUDE_PREFIX):
            continue
        entries[n] = (read(rel), 0o644)
    for dirpath, _dirs, names in os.walk(core_dist):
        for name in names:
            full = os.path.join(dirpath, name)
            rel = nfc(os.path.relpath(full, ROOT)).replace(os.sep, '/')
            with open(full, 'rb') as f:
                entries[rel] = (f.read(), 0o644)
    # Next.js가 형 검사 때 찾는 파일 (git에는 올리지 않는다)
    entries['openredaction-main/site/next-env.d.ts'] = (
        b'/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n\n'
        b'// NOTE: This file should not be edited\n'
        b'// see https://nextjs.org/docs/app/api-reference/config/typescript for more information.\n',
        0o644,
    )
    for rel in WIN_ROOT_DOCS:
        entries[nfc(rel)] = (read(rel), 0o644)
    pk = os.path.join(ROOT, 'packaging', 'windows')
    for rel in ['README-WINDOWS.txt', 'install-windows.bat', 'start-windows.bat', 'windows/install.ps1', 'windows/start.ps1']:
        with open(os.path.join(pk, rel), 'rb') as f:
            data = f.read()
        data = data.replace(b'{{VERSION}}', version.encode('ascii'))
        if b'{{' in data:
            raise SystemExit(f'채우지 못한 자리표시가 남았습니다: {rel}')
        entries[rel] = (data, 0o644)
    with open(node_zip, 'rb') as f:
        entries[f'runtime/{NODE_ZIP_NAME}'] = (f.read(), 0o644)

    manifest = {
        'product': 'SilroMasking Legal Pro',
        'version': version,
        'platform': 'win32-x64',
        'windowsDeviceTested': False,
        'node': {
            'version': NODE_VERSION,
            'file': NODE_ZIP_NAME,
            'sha256': NODE_ZIP_SHA256,
            'source': f'https://nodejs.org/dist/{NODE_VERSION}/{NODE_ZIP_NAME}',
        },
        'files': [{'path': p, 'sha256': sha256_bytes(entries[p][0])} for p in sorted(entries)],
    }
    entries['windows/package-manifest.json'] = (
        (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode('utf-8'), 0o644)

    top = f'SilroMasking-Legal-Pro-v{version}-Windows-x64'
    out = os.path.join(ROOT, 'dist', f'silro-masking-v{version}-windows-x64.zip')
    with zipfile.ZipFile(out, 'w') as zf:
        for p in sorted(entries):
            data, mode = entries[p]
            add(zf, f'{top}/{p}', data, mode)
    print(f'  Windows 묶음: {out} ({len(entries)}개 파일, {os.path.getsize(out) / 1e6:.1f} MB)')
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('version')
    ap.add_argument('--node-zip', help=f'{NODE_ZIP_NAME} 경로 (없으면 Windows 묶음은 만들지 않음)')
    args = ap.parse_args()
    version = args.version.lstrip('v')

    site_pkg = json.loads(read('openredaction-main/site/package.json'))
    if site_pkg.get('version') != version:
        raise SystemExit(f"site/package.json의 판({site_pkg.get('version')})과 다릅니다: {version}")
    status = subprocess.run(['git', '-C', ROOT, 'status', '--porcelain'], capture_output=True, check=True).stdout.decode()
    untracked = [line[3:] for line in status.splitlines() if line.startswith('??')]
    if untracked:
        raise SystemExit('git에 올리지 않은 새 파일이 있습니다. git add 한 뒤 다시 돌리세요:\n  ' + '\n  '.join(untracked))

    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
    print('[1/3] macOS 도우미·실행기 만들기')
    helper = build_mac_binaries()
    files = tracked_files()
    print('[2/3] 일반 묶음')
    outs = [build_general(version, files, helper)]
    print('[3/3] Windows 묶음')
    if args.node_zip:
        outs.append(build_windows(version, files, args.node_zip))
    else:
        print('  --node-zip 이 없어 건너뜁니다')
    sums = os.path.join(ROOT, 'dist', 'SHA256SUMS')
    with open(sums, 'w') as f:
        for o in outs:
            f.write(f'{sha256_file(o)}  downloads/{os.path.basename(o)}\n')
    print(open(sums).read())


if __name__ == '__main__':
    main()
