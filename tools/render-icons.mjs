// Renders the app icon PNGs from the SVG sources in mobile/assets/brand/.
// Dev-only (needs the `sharp` devDependency): node tools/render-icons.mjs
import sharp from 'sharp'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const brand = (f) => path.join(root, 'mobile/assets/brand', f)
const out = (f) => path.join(root, 'mobile/assets', f)

const jobs = [
  ['icon.svg', 'icon.png', 1024],
  ['adaptive-foreground.svg', 'adaptive-icon.png', 1024],
  ['adaptive-monochrome.svg', 'adaptive-monochrome.png', 1024],
  ['adaptive-foreground.svg', 'splash-icon.png', 1024],
  ['icon.svg', 'favicon.png', 48],
  ['icon.svg', 'play-store-512.png', 512],
]

for (const [src, dest, size] of jobs) {
  // Render at the target size from the vector (density scales the 1024px SVG)
  await sharp(brand(src), { density: Math.max(72, (72 * size) / 1024) })
    .resize(size, size)
    .png()
    .toFile(out(dest))
  console.log(`${dest.padEnd(26)} ${size}×${size}  ← ${src}`)
}
