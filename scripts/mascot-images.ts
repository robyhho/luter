// Builds the mascot's app images from the drawings in design/mascot/:
//   node scripts/mascot-images.ts
//
// base.jpg is the mascot at rest. Every other full-body drawing is the same picture with only the eyes or the mouth
// changed, so the change is lifted out as a small feathered layer that the living mascot lays over the base.
// head.jpg becomes the favicon and app icons.
import { writeFile } from 'node:fs/promises'
import sharp, { type Sharp } from 'sharp'

const design = new URL('../design/mascot/', import.meta.url)
const root = new URL('../', import.meta.url)
const path = (rel: string) => new URL(rel, root).pathname

const SIZE = 512
const ICON_BACKGROUND = '#F3E3C8'
const LAYERS = ['eyes-closed', 'eyes-happy', 'mouth-small', 'mouth-wide', 'mouth-o'] as const

interface Raw {
  data: Buffer
  width: number
  height: number
}

async function load(name: string): Promise<Raw> {
  const { data, info } = await sharp(new URL(`${name}.jpg`, design).pathname)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

/** The white around the drawing, found by flooding in from the edges so whites inside it (eye highlights) stay. */
function background({ data, width, height }: Raw): Uint8Array {
  const bg = new Uint8Array(width * height)
  const white = (i: number) => {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2]
    return Math.min(r, g, b) > 226 && Math.max(r, g, b) - Math.min(r, g, b) < 28
  }
  const queue = new Int32Array(width * height)
  let head = 0, tail = 0
  const push = (i: number) => {
    if (bg[i] || !white(i)) return
    bg[i] = 1
    queue[tail++] = i
  }
  for (let x = 0; x < width; x++) push(x), push((height - 1) * width + x)
  for (let y = 0; y < height; y++) push(y * width), push(y * width + width - 1)
  while (head < tail) {
    const i = queue[head++]
    const x = i % width
    if (x > 0) push(i - 1)
    if (x < width - 1) push(i + 1)
    if (i >= width) push(i - width)
    if (i < width * (height - 1)) push(i + width)
  }
  // One more pixel, so the pale anti-aliased rim doesn't show as a halo on a coloured background.
  const grown = bg.slice()
  for (let i = 0; i < bg.length; i++) {
    if (bg[i]) continue
    const x = i % width
    if ((x > 0 && bg[i - 1]) || (x < width - 1 && bg[i + 1]) || bg[i - width] || bg[i + width]) grown[i] = 1
  }
  return grown
}

// Built by hand: in sharp 0.35, resizing after joinChannel loses the colour.
function withAlpha(img: Raw, alpha: Buffer): Sharp {
  const rgba = Buffer.alloc(img.width * img.height * 4)
  for (let i = 0; i < img.width * img.height; i++) {
    rgba[i * 4] = img.data[i * 3]
    rgba[i * 4 + 1] = img.data[i * 3 + 1]
    rgba[i * 4 + 2] = img.data[i * 3 + 2]
    rgba[i * 4 + 3] = alpha[i]
  }
  return sharp(rgba, { raw: { width: img.width, height: img.height, channels: 4 } })
}

async function cutout(img: Raw): Promise<{ png: Sharp; box: Box; inside: Uint8Array }> {
  const bg = background(img)
  const alpha = Buffer.alloc(img.width * img.height)
  for (let i = 0; i < alpha.length; i++) alpha[i] = bg[i] ? 0 : 255
  const soft = await sharp(alpha, { raw: { width: img.width, height: img.height, channels: 1 } }).blur(0.8).extractChannel(0).raw().toBuffer()
  const png = withAlpha(img, soft)
  return { png, box: bounds(alpha, img.width, img.height), inside: alpha }
}

interface Box {
  left: number
  top: number
  width: number
  height: number
}

function bounds(alpha: Uint8Array | Buffer, width: number, height: number): Box {
  let x0 = width, y0 = height, x1 = 0, y1 = 0
  for (let i = 0; i < alpha.length; i++) {
    if (!alpha[i]) continue
    const x = i % width, y = (i - x) / width
    x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y)
  }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
}

/** A square around the box with some room, kept inside the image. */
function square(box: Box, width: number, height: number, pad: number): Box {
  const side = Math.min(Math.max(box.width, box.height) + pad * 2, width, height)
  const cx = box.left + box.width / 2, cy = box.top + box.height / 2
  const left = Math.round(Math.min(Math.max(cx - side / 2, 0), width - side))
  const top = Math.round(Math.min(Math.max(cy - side / 2, 0), height - side))
  return { left, top, width: side, height: side }
}

/**
 * Where a variant differs from the base inside the drawing, with a soft edge so the layer blends in without a seam.
 * The white around the drawing is left out: compression noise there would make a layer cover empty space.
 */
async function changed(base: string, variant: string, inside: Uint8Array): Promise<Buffer> {
  // Compared softened, or JPEG noise along every outline counts as a change. Brightness finds where the drawing
  // changed (colour alone also catches faint shading shifts across the body); colour then fills that area in, since
  // in grey the eye whites match the cream skin around them and the old eyes would show through.
  const soft = (name: string) =>
    sharp(new URL(`${name}.jpg`, design).pathname).removeAlpha().blur(2).raw().toBuffer({ resolveWithObject: true })
  const [a, b] = await Promise.all([soft(base), soft(variant)])
  const { width, height } = a.info
  const grey = (d: Buffer, i: number) => 0.3 * d[i * 3] + 0.59 * d[i * 3 + 1] + 0.11 * d[i * 3 + 2]
  const where = Buffer.alloc(width * height)
  for (let i = 0; i < where.length; i++) where[i] = inside[i] && Math.abs(grey(a.data, i) - grey(b.data, i)) > 40 ? 1 : 0
  const area = bounds(where, width, height)
  const margin = 30
  const mask = Buffer.alloc(width * height)
  for (let i = 0; i < mask.length; i++) {
    const x = i % width, y = (i - x) / width
    if (!inside[i] || x < area.left - margin || x > area.left + area.width + margin) continue
    if (y < area.top - margin || y > area.top + area.height + margin) continue
    let d = 0
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a.data[i * 3 + c] - b.data[i * 3 + c]))
    mask[i] = d > 30 ? 255 : 0
  }
  // Wide enough to close the gaps inside a changed area, so none of the base shows through.
  const blurred = await sharp(mask, { raw: { width, height, channels: 1 } }).blur(10).extractChannel(0).raw().toBuffer()
  for (let i = 0; i < blurred.length; i++) blurred[i] = Math.min(255, blurred[i] * 4)
  return blurred
}

const percent = (v: number) => Math.round(v * 10000) / 100

async function figure(): Promise<void> {
  const base = await load('base')
  const { png, box, inside } = await cutout(base)
  const crop = square(box, base.width, base.height, 30)
  const scale = SIZE / crop.width
  await png.clone().extract(crop).resize(SIZE, SIZE).webp({ quality: 88, alphaQuality: 90 }).toFile(path('public/mascot.webp'))
  console.log('public/mascot.webp')

  const layers: Record<string, Box> = {}
  for (const name of LAYERS) {
    const variant = await load(name)
    const alpha = await changed('base', name, inside)
    const area = bounds(alpha, base.width, base.height)
    const left = Math.floor((area.left - crop.left) * scale)
    const top = Math.floor((area.top - crop.top) * scale)
    const width = Math.ceil(area.width * scale) + 1
    const height = Math.ceil(area.height * scale) + 1
    // Cut from the variant scaled the same way as the base, so the layer lands on the same pixels.
    const full = await withAlpha(variant, alpha)
      .extract(crop)
      .resize(SIZE, SIZE)
      .png()
      .toBuffer()
    await sharp(full)
      .extract({ left, top, width: Math.min(width, SIZE - left), height: Math.min(height, SIZE - top) })
      .webp({ quality: 88, alphaQuality: 90 })
      .toFile(path(`public/mascot/${name}.webp`))
    layers[name] = { left: percent(left / SIZE), top: percent(top / SIZE), width: percent(width / SIZE), height: percent(height / SIZE) }
    console.log(`public/mascot/${name}.webp`)
  }
  const source = `// Written by scripts/mascot-images.ts: where each layer sits on the base, in percent of its width and height.\nexport const layers = ${JSON.stringify(layers, null, 2)}\n`
  await writeFile(path('src/mascot/layers.ts'), source)
  console.log('src/mascot/layers.ts')
}

async function icons(): Promise<void> {
  const head = await load('head')
  const { png, box } = await cutout(head)
  const art = await png.clone().extract(box).png().toBuffer()

  const onBackground = async (file: string, size: number, fill: number) => {
    const fit = Math.round(size * fill)
    const inner = await sharp(art).resize(fit, fit, { fit: 'inside' }).png().toBuffer()
    const { width = fit, height = fit } = await sharp(inner).metadata()
    await sharp({ create: { width: size, height: size, channels: 3, background: ICON_BACKGROUND } })
      .composite([{ input: inner, left: Math.round((size - width) / 2), top: Math.round((size - height) / 2) }])
      .png({ compressionLevel: 9 })
      .toFile(path(file))
    console.log(file)
  }
  await onBackground('public/icons/apple-touch-icon.png', 180, 0.84)
  await onBackground('public/icons/icon-192.png', 192, 0.84)
  await onBackground('public/icons/icon-512.png', 512, 0.84)
  // Android crops maskable icons to a circle, so the art stays inside its middle 80%.
  await onBackground('public/icons/icon-maskable-512.png', 512, 0.66)

  const clear = { r: 0, g: 0, b: 0, alpha: 0 }
  await sharp(art).resize(64, 64, { fit: 'contain', background: clear }).png().toFile(path('public/favicon.png'))
  console.log('public/favicon.png')
  // The whole body is too small to read in the header and next to transcript lines.
  await sharp(art).resize(192, 192, { fit: 'contain', background: clear }).webp({ quality: 88, alphaQuality: 90 }).toFile(path('public/mascot-head.webp'))
  console.log('public/mascot-head.webp')
}

await figure()
await icons()
