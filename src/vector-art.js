import { structureArt } from './structure-art.js';

// Keep dimensions independent of the camera. The SVG remains the source for
// exports and UI thumbnails, including when a map sprite is already cached.
export function svgURL(viewBox, body, scale = 3) {
  const [, , width, height] = viewBox.split(' ').map(Number);
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width * scale}" height="${height * scale}">${body}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
}

export const structureBox = '-40 -60 80 82';
export function structureURL(id, opts = {}) {
  return svgURL(structureBox, structureArt(id, { powered: true, material: 'alloy', ...opts }));
}

const sprites = new Map();
// Drawing the same SVG image hundreds of times can replay all of its vector
// paths on every pan. Rasterize once at the source's intrinsic resolution,
// retaining at most 8 megapixels (32 MiB of RGBA data) for the map.
const pixelBudget = 8 * 1024 * 1024;
const surfaces = new Map();
let pixels = 0;

function discardSurface(image) {
  const surface = surfaces.get(image);
  if (!surface) return;
  pixels -= surface.width * surface.height;
  surfaces.delete(image);
}

function mapSprite(ctx, image) {
  const doc = ctx.canvas?.ownerDocument;
  if (!doc) return image;
  const cached = surfaces.get(image);
  if (cached) {
    surfaces.delete(image);
    surfaces.set(image, cached);
    return cached;
  }
  const size = image.naturalWidth * image.naturalHeight;
  if (!size || size > pixelBudget) return image;
  while (pixels + size > pixelBudget) discardSurface(surfaces.keys().next().value);
  const surface = doc.createElement('canvas');
  surface.width = image.naturalWidth;
  surface.height = image.naturalHeight;
  const brush = surface.getContext('2d');
  if (!brush) return image;
  brush.drawImage(image, 0, 0);
  surfaces.set(image, surface);
  pixels += size;
  return surface;
}

export function vectorSprite(key, viewBox, makeBody, scale = 3) {
  let image = sprites.get(key);
  if (image) {
    sprites.delete(key);
  } else {
    image = typeof Image === 'undefined' ? {} : new Image();
    image.src = svgURL(viewBox, makeBody(), scale);
    if (sprites.size >= 512) {
      const oldest = sprites.keys().next().value;
      discardSurface(sprites.get(oldest));
      sprites.delete(oldest);
    }
  }
  sprites.set(key, image);
  return image;
}

export function stamp(ctx, image, x, y, w, h) {
  if (image.complete === false || image.naturalWidth === 0) return;
  ctx.drawImage(mapSprite(ctx, image), x, y, w, h);
}
