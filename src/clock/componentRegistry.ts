import type { ReusableComponent } from '../schema/types';

/**
 * Runtime lookup for reusable components.
 * The app store pushes the current components (user + installed plugin) here so the
 * renderer can resolve `component` elements without importing the store.
 */
let components: ReusableComponent[] = [];

export function setRuntimeComponents(list: ReusableComponent[]): void {
  components = Array.isArray(list) ? list.slice(0, 200) : [];
}

export function getRuntimeComponent(id: string): ReusableComponent | undefined {
  if (!id) return undefined;
  return components.find((c) => c.id === id);
}

export function listRuntimeComponents(): ReusableComponent[] {
  return components.slice();
}
