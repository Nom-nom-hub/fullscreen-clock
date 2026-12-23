import type { DesignElement, ReusableComponent } from '../schema/types';
import { newId } from '../schema/defaults';

/** Turn selected canvas elements into one reusable component with relative positions. */
export function buildUserComponent(name: string, elements: DesignElement[]): ReusableComponent | null {
  if (!Array.isArray(elements) || elements.length === 0) return null;
  const cloned = (JSON.parse(JSON.stringify(elements)) as DesignElement[]).slice(0, 80);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of cloned) {
    const hw = el.size.width / 2;
    const hh = el.size.height / 2;
    minX = Math.min(minX, el.position.x - hw);
    minY = Math.min(minY, el.position.y - hh);
    maxX = Math.max(maxX, el.position.x + hw);
    maxY = Math.max(maxY, el.position.y + hh);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  const clamp = (v: number) => Math.max(8, Math.min(4000, Math.round(v)));
  const width = clamp(maxX - minX);
  const height = clamp(maxY - minY);
  cloned.forEach((el, i) => {
    el.position = { x: el.position.x - minX, y: el.position.y - minY };
    el.z = i + 1;
  });
  const cleanName = (name || '').replace(/[\u0000-\u001F]/g, '').trim().slice(0, 60) || 'Component';
  return {
    id: newId('cmp'),
    name: cleanName,
    width,
    height,
    elements: cloned,
    createdAt: new Date().toISOString(),
    source: 'user',
  };
}
