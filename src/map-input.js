import { step } from './hex.js';
import { tileAt, tileEntityId } from './spatial.js';

// Clockwise around the keyboard's S key. Projection rotates ground north
// toward the upper right, so screen right is the grid's northeast neighbor.
export const cursorDirections = new Map([
  ['w', 'nw'], ['e', 'n'], ['d', 'ne'], ['x', 'se'], ['z', 's'], ['a', 'sw'],
]);

export function pastTapThreshold(start, event) {
  const distance = Math.abs(event.offsetX - start.x) + Math.abs(event.offsetY - start.y);
  return distance > (start.touch ? 10 : 5);
}

// The cursor belongs to the view. Never store it on a tile or in a save.
export function createMapCursor(camera, output) {
  let point = null;
  function clear() {
    if (!point) return;
    point = null;
    camera.hover = null;
    output.hidden = true;
    output.textContent = '';
    delete output.dataset.tile;
  }
  function move(site, z, direction, action) {
    const { w, h, zoom } = camera;
    const mid = Math.floor(site.size / 2);
    const start = point ?? camera.screenToTile(w / 2, h / 2, site, z) ?? {x:mid, y:mid, z};
    const [x, y] = direction ? step(start.x, start.y, direction) : [start.x, start.y];
    const next = {x, y, z};
    point = tileAt(site, next) ? next : start;
    const tile = tileAt(site, point);
    if (!tile) return clear();
    const origin = camera.origin(site);
    const [u, v] = camera.project(point.x, point.y);
    const cx = origin.x + u * zoom, cy = origin.y + v * zoom;
    // Keep the target clear of the side rails and order bar. Only move
    // the camera as far as necessary when a key crosses the safe edge.
    const inset = Math.min(w / 3, w <= 760 ? 92 : 148);
    const upper = Math.min(h / 3, 130), lower = Math.min(h / 3, 175);
    camera.pan.x += Math.max(inset, Math.min(w - inset, cx)) - cx;
    camera.pan.y += Math.max(upper, Math.min(h - lower, cy)) - cy;
    camera.hover = { ...point, keyboard:true };
    output.dataset.tile = tileEntityId(site.id, point.x, point.y, z);
    const label = (tile.building || tile.terrain || 'hex').replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    output.textContent = `W E / A D / Z X · Floor ${z} · ${point.x} / ${point.y} · ${label} · Enter to ${action}`;
    output.hidden = false;
  }
  return { get point() { return point; }, clear, move };
}
