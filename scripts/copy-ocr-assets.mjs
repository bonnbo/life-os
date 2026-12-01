// Copies Tesseract worker/core/language files into public/ocr so the app
// serves them itself (no third-party CDN, cached offline by the service worker).
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const out = join(import.meta.dirname, '..', 'public', 'ocr')
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`))
const files = [
  [join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), 'worker.min.js'],
  ...['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'].map((f) => [join(pkgDir('tesseract.js-core'), f), `core/${f}`]),
  [join(pkgDir('@tesseract.js-data/tha'), '4.0.0_best_int', 'tha.traineddata.gz'), 'lang/tha.traineddata.gz'],
  [join(pkgDir('@tesseract.js-data/eng'), '4.0.0_best_int', 'eng.traineddata.gz'), 'lang/eng.traineddata.gz'],
]
for (const [src, dst] of files) {
  if (!existsSync(src)) throw new Error(`missing OCR asset: ${src}`)
  mkdirSync(dirname(join(out, dst)), { recursive: true })
  cpSync(src, join(out, dst))
}
console.log(`OCR assets → public/ocr (${files.length} files)`)
