/**
 * On-device slip reading: QR (bank reference) + Tesseract OCR (Thai + English).
 * The image and the OCR text never leave the device and are never stored –
 * only the confirmed fields are saved.
 * OCR files are served by the app itself from ./ocr/ (see scripts/copy-ocr-assets.mjs).
 */
import jsQR from 'jsqr'
import type { Worker } from 'tesseract.js'
import { dateHintFromRef, parseSlipQr, parseSlipText, type SlipFields } from '@/lib/money'

export interface SlipResult extends SlipFields {
  refSource: 'qr' | 'text' | null
}

const MAX_SIDE = 1600
let workerPromise: Promise<Worker> | null = null

function assetUrl(path: string) {
  return new URL(`ocr/${path}`, document.baseURI).href
}

async function getWorker(onProgress?: (p: number, label: string) => void): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM } = await import('tesseract.js')
      return createWorker(['tha', 'eng'], OEM.LSTM_ONLY, {
        workerPath: assetUrl('worker.min.js'),
        corePath: assetUrl('core'),
        langPath: assetUrl('lang'),
        gzip: true,
        logger: (m: { status: string; progress: number }) => onProgressRef.current?.(m.progress, m.status),
      })
    })()
    workerPromise.catch(() => (workerPromise = null))
  }
  onProgressRef.current = onProgress
  return workerPromise
}
const onProgressRef: { current?: (p: number, label: string) => void } = {}

export async function terminateSlipReader() {
  const w = await workerPromise?.catch(() => null)
  workerPromise = null
  await w?.terminate()
}

async function toCanvas(file: Blob, maxSide = MAX_SIDE) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  return { canvas: c, ctx }
}

/** Try the whole slip, then upscaled quadrants (slip QRs are small). */
function findQr(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): string | null {
  const full = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const hit = jsQR(full.data, full.width, full.height, { inversionAttempts: 'dontInvert' })
  if (hit?.data) return hit.data
  const w = canvas.width / 2
  const h = canvas.height / 2
  for (const [x, y] of [[w, h], [0, h], [w, 0], [0, 0]]) {
    const c = document.createElement('canvas')
    c.width = w * 2
    c.height = h * 2
    const cx = c.getContext('2d', { willReadFrequently: true })!
    cx.imageSmoothingEnabled = false
    cx.drawImage(canvas, x, y, w, h, 0, 0, c.width, c.height)
    const img = cx.getImageData(0, 0, c.width, c.height)
    const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
    if (r?.data) return r.data
  }
  return null
}

export async function readSlip(file: Blob, today: string, onProgress?: (p: number, label: string) => void): Promise<SlipResult> {
  const { canvas, ctx } = await toCanvas(file)
  onProgress?.(0.05, 'อ่าน QR')
  const qr = findQr(canvas, ctx)
  const qrRef = qr ? parseSlipQr(qr)?.transRef ?? null : null

  const worker = await getWorker(onProgress)
  const { data } = await worker.recognize(canvas)
  const fields = parseSlipText(data.text ?? '')

  const ref = qrRef ?? fields.ref
  const hint = ref ? dateHintFromRef(ref, today) : null
  return {
    ...fields,
    ref,
    refSource: qrRef ? 'qr' : fields.ref ? 'text' : null,
    date: fields.date ?? hint?.date ?? null,
    time: fields.time ?? hint?.time ?? null,
  }
}
