// Renders the Transcodify brand mark from build/icon.svg into the PNG sizes used by
// Electron Builder and the public website. Run with: npm run gen:icon
import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const svg = readFileSync(path.join(root, 'build/icon.svg'))
const sizes = [16, 32, 48, 64, 128, 256, 512, 1024]

mkdirSync(path.join(root, 'build/icons'), { recursive: true })
mkdirSync(path.join(root, 'site/assets'), { recursive: true })

for (const size of sizes) {
  const rendered = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render()
  writeFileSync(path.join(root, 'build/icons', `${size}x${size}.png`), rendered.asPng())
}
for (const size of [512, 1024]) {
  const rendered = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render()
  writeFileSync(
    path.join(root, 'build', size === 1024 ? 'icons/1024x1024.png' : 'icon.png'),
    rendered.asPng()
  )
}
for (const size of [180, 512]) {
  const rendered = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render()
  writeFileSync(
    path.join(root, 'site/assets', size === 180 ? 'apple-touch-icon.png' : 'icon-512.png'),
    rendered.asPng()
  )
}
writeFileSync(path.join(root, 'site/assets/logo.svg'), svg)
writeFileSync(path.join(root, 'site/assets/favicon.svg'), svg)
console.log('Generated app icons and website brand assets from build/icon.svg')
