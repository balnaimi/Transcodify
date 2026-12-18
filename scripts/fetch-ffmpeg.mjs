#!/usr/bin/env node
// fetch-ffmpeg.mjs — download the pinned FFmpeg build and stage it for packaging.
//
// The app ships its own FFmpeg (offline-first): this script fetches a pinned,
// checksum-verified FFmpeg-Builds build into:
//   build/.ffmpeg-cache/<archive>   (download cache, reused across builds)
//   build/ffmpeg/bin/{ffmpeg,ffprobe}
//   build/ffmpeg/lib/*.so*          (shared build, RPATH=$ORIGIN/../lib)
//
// electron-builder copies build/ffmpeg to resources/ffmpeg (see electron-builder.yml).
//
// Usage: node scripts/fetch-ffmpeg.mjs [--force]
// Env:
//   TRANSCODIFY_SKIP_FFMPEG=1   skip the download (packaging without a bundled engine)
//   TRANSCODIFY_FFMPEG_URL=...  override the archive URL (still checksum-checked unless
//                           TRANSCODIFY_FFMPEG_SHA256 is set too)

import { createHash } from 'crypto'
import { execFileSync } from 'child_process'
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'fs'
import { basename, join, dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

// Pinned engine: FFmpeg-Builds, FFmpeg 8.1.4 GPL shared build.
// GPL gives us libx264/libx265/libsvtav1/libvpx/libopus/xvid and friends, which is
// what "supports as many formats as possible" requires.
const PINNED = {
  version: '8.1.4',
  release: 'autobuild-2026-12-18-12-47',
  archive: 'ffmpeg-n8.1.4-43-gfc652537fd-linux64-gpl-shared-8.1.tar.xz',
  sha256: 'c2445bbcf9cfa156c371aac369468524743695c9335b8b1bb9906e70c1b4bb2f',
  url: 'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-18-12-47/ffmpeg-n8.1.4-43-gfc652537fd-linux64-gpl-shared-8.1.tar.xz'
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE_DIR = join(ROOT, 'build', '.ffmpeg-cache')
const OUT_DIR = join(ROOT, 'build', 'ffmpeg')
const TMP_DIR = join(ROOT, 'build', '.ffmpeg-extract')
const STAMP = join(OUT_DIR, 'VERSION')

// Files we intentionally do not ship (ffplay is a 21 MB extra we never use).
const DROP_BINARIES = new Set(['ffplay'])

function log(msg) {
  console.log(`[fetch-ffmpeg] ${msg}`)
}

function sha256(file) {
  const hash = createHash('sha256')
  hash.update(readFileSync(file))
  return hash.digest('hex')
}

function download(url, dest) {
  log(`downloading ${url}`)
  execFileSync('curl', ['-fSL', '--retry', '3', '--retry-delay', '2', '-o', dest, url], {
    stdio: 'inherit'
  })
}

/**
 * The published tarball links libav*.so -> an absolute build path. Rewrite every
 * symlink to a plain file name inside the same directory so the bundle stays
 * portable (and drop the ones that cannot be resolved).
 */
function normalizeLibSymlinks(libDir) {
  if (!existsSync(libDir)) return
  for (const entry of readdirSync(libDir, { withFileTypes: true })) {
    if (!entry.isSymbolicLink()) continue
    const full = join(libDir, entry.name)
    const target = basename(readlinkSync(full))
    const resolved = join(libDir, target)
    rmSync(full)
    if (target !== entry.name && existsSync(resolved)) {
      symlinkSync(target, full)
    } else {
      log(`dropped unresolvable symlink ${entry.name}`)
    }
  }
}

function main() {
  const force = process.argv.includes('--force')

  if (process.env.TRANSCODIFY_SKIP_FFMPEG === '1') {
    log('TRANSCODIFY_SKIP_FFMPEG=1 — skipping the bundled engine download.')
    return
  }

  const url = process.env.TRANSCODIFY_FFMPEG_URL || PINNED.url
  const expected = process.env.TRANSCODIFY_FFMPEG_SHA256 || PINNED.sha256
  const archiveName = url.split('/').pop()
  const archivePath = join(CACHE_DIR, archiveName)

  if (!force && existsSync(STAMP) && readFileSync(STAMP, 'utf8').trim() === expected) {
    log(`already staged (${OUT_DIR}) — nothing to do.`)
    return
  }

  mkdirSync(CACHE_DIR, { recursive: true })

  const cached = existsSync(archivePath) && sha256(archivePath) === expected
  if (cached) {
    log(`using cached archive ${archivePath}`)
  } else {
    if (existsSync(archivePath)) rmSync(archivePath)
    download(url, archivePath)
    const actual = sha256(archivePath)
    if (actual !== expected) {
      console.error(`[fetch-ffmpeg] checksum mismatch\nexpected: ${expected}\nactual:   ${actual}`)
      process.exit(1)
    }
    log('checksum verified.')
  }

  // Extract bin/ and lib/ from the archive into build/ffmpeg.
  rmSync(TMP_DIR, { recursive: true, force: true })
  mkdirSync(TMP_DIR, { recursive: true })
  log('extracting...')
  execFileSync('tar', ['-xJf', archivePath, '-C', TMP_DIR], { stdio: 'inherit' })

  const entries = readdirSync(TMP_DIR).filter((e) => statSync(join(TMP_DIR, e)).isDirectory())
  if (entries.length === 0) {
    console.error('[fetch-ffmpeg] unexpected archive layout: no top-level directory.')
    process.exit(1)
  }
  const src = join(TMP_DIR, entries[0])

  rmSync(OUT_DIR, { recursive: true, force: true })
  mkdirSync(join(OUT_DIR, 'bin'), { recursive: true })

  const srcBin = join(src, 'bin')
  for (const file of readdirSync(srcBin)) {
    if (DROP_BINARIES.has(file)) continue
    if (!/^(ffmpeg|ffprobe)(\.exe)?$/.test(file)) continue
    const dest = join(OUT_DIR, 'bin', file)
    copyFileSync(join(srcBin, file), dest)
    chmodSync(dest, 0o755)
  }

  const srcLib = join(src, 'lib')
  if (existsSync(srcLib)) cpSync(srcLib, join(OUT_DIR, 'lib'), { recursive: true })
  normalizeLibSymlinks(join(OUT_DIR, 'lib'))

  // Ship the licence texts next to the binaries for licence compliance.
  for (const file of readdirSync(src)) {
    if (/^(LICENSE|COPYING)/i.test(file)) copyFileSync(join(src, file), join(OUT_DIR, file))
  }

  rmSync(TMP_DIR, { recursive: true, force: true })

  const ffmpeg = join(OUT_DIR, 'bin', 'ffmpeg')
  if (!existsSync(ffmpeg)) {
    console.error('[fetch-ffmpeg] ffmpeg binary missing after extraction.')
    process.exit(1)
  }

  const banner = execFileSync(ffmpeg, ['-hide_banner', '-version'], { encoding: 'utf8' })
  const firstLine = banner.split('\n')[0].trim()
  log(`staged engine: ${firstLine}`)

  writeFileSync(STAMP, expected + '\n', 'utf8')
  log(`done → ${OUT_DIR}`)
}

main()
