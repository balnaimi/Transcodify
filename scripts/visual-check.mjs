#!/usr/bin/env node
// Visual regression check: renders fixed screens in the real app, compares them with the
// committed references in tests/visual and fails when the interface moved.
//
//   npm run test:visual          compare (exit code 1 on a mismatch)
//   npm run test:visual:update   refresh the references

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixtures = path.join(root, 'tests/.tmp/visual')
const shots = path.join(root, 'tests/.tmp/visual-shots')
const refs = path.join(root, 'tests/visual')
const resultFile = path.join(root, 'tests/.tmp/visual-result.json')
// A throw-away profile per run: a restored queue from an earlier run would change the
// "empty" screen and break the comparison.
const profile = path.join(root, 'tests/.tmp/visual-profile')
const update = process.argv.includes('--update')
const bundledFfmpeg = path.join(root, 'build/ffmpeg/bin/ffmpeg')
const ffmpeg = existsSync(bundledFfmpeg) ? bundledFfmpeg : 'ffmpeg'

if (spawnSync(ffmpeg, ['-version'], { stdio: 'ignore' }).status !== 0) {
  console.log('visual: skipped (no bundled or system ffmpeg found)')
  process.exit(0)
}

rmSync(fixtures, { recursive: true, force: true })
mkdirSync(fixtures, { recursive: true })
rmSync(shots, { recursive: true, force: true })
rmSync(profile, { recursive: true, force: true })
// Electron uses the application name for its user-data folder. Keep both possible
// casings populated so the throw-away profile is independent of the launch method.
for (const folder of ['Transcodify', 'transcodify']) {
  mkdirSync(path.join(profile, folder), { recursive: true })
  writeFileSync(
    path.join(profile, folder, 'settings.json'),
    JSON.stringify({ language: 'en', interfaceMode: 'advanced' }, null, 2)
  )
}

const clips = [
  [
    'visual-a.mp4',
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=25:duration=12',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=12',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-c:a',
      'aac',
      '-shortest'
    ]
  ],
  [
    'visual-b.mp4',
    [
      '-f',
      'lavfi',
      '-i',
      'smptebars=size=854x480:rate=30:duration=8',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=660:duration=8',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-c:a',
      'aac',
      '-shortest'
    ]
  ],
  [
    'visual-c.mp3',
    ['-f', 'lavfi', '-i', 'sine=frequency=330:duration=20', '-c:a', 'libmp3lame', '-b:a', '128k']
  ],
  [
    'visual-hdr.mp4',
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=25:duration=6',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=520:duration=6',
      '-vf',
      'format=yuv420p10le',
      '-c:v',
      'libx265',
      '-preset',
      'veryfast',
      '-x265-params',
      'log-level=error:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,1):max-cll=1000,400',
      '-color_primaries',
      'bt2020',
      '-color_trc',
      'smpte2084',
      '-colorspace',
      'bt2020nc',
      '-color_range',
      'tv',
      '-c:a',
      'aac',
      '-shortest'
    ]
  ]
]

for (const [name, args] of clips) {
  const target = path.join(fixtures, name)
  if (existsSync(target)) continue
  const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args, target], {
    stdio: 'inherit'
  })
  if (result.status !== 0) {
    console.error(`visual: could not create the fixture ${name}`)
    process.exit(1)
  }
}

const electron = path.join(root, 'node_modules/electron/dist/electron')
const run = spawnSync(
  electron,
  [
    '.',
    '--ozone-platform=headless',
    '--ozone-override-screen-size=1400,900',
    '--disable-gpu',
    '--no-sandbox'
  ],
  {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      TRANSCODIFY_VISUAL: '1',
      TRANSCODIFY_VISUAL_SHOTS: shots,
      TRANSCODIFY_VISUAL_REF: refs,
      TRANSCODIFY_VISUAL_FIXTURES: fixtures,
      TRANSCODIFY_VISUAL_RESULT: resultFile,
      TRANSCODIFY_VISUAL_UPDATE: update ? '1' : '0',
      // Pin the theme so references do not depend on the build machine's preference.
      TRANSCODIFY_VISUAL_THEME: process.env.TRANSCODIFY_VISUAL_THEME || 'dark',
      XDG_CONFIG_HOME: profile,
      XDG_CACHE_HOME: path.join(profile, 'cache')
    },
    timeout: 180000
  }
)

if (!existsSync(resultFile)) {
  console.error('visual: the app did not report any result')
  console.error(run.stderr?.toString().split('\n').slice(-8).join('\n') ?? '')
  process.exit(1)
}

const results = JSON.parse(readFileSync(resultFile, 'utf8'))
const width = Math.max(...results.map((row) => row.name.length))
let failed = 0

for (const row of results) {
  const label = row.name.padEnd(width)
  if (row.status === 'fail') failed++
  if (row.status === 'error') failed++
  const detail =
    row.status === 'pass'
      ? update
        ? 'reference updated'
        : `${(row.ratio * 100).toFixed(2)}% pixels differ`
      : row.status === 'new'
        ? 'new reference written'
        : row.status === 'fail'
          ? `${(row.ratio * 100).toFixed(2)}% pixels differ (limit 1.10%)`
          : `error: ${row.message}`
  console.log(`  ${row.status === 'pass' ? 'ok  ' : 'FAIL'} ${label}  ${detail}`)
}

console.log(
  `\nvisual: ${results.length - failed}/${results.length} screens match` +
    (update ? ' (references updated)' : '')
)
process.exit(failed > 0 ? 1 : 0)
