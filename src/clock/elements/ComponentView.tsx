import { memo, type ReactNode } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { getRuntimeComponent } from '../componentRegistry';

interface Props {
  el: DesignElement;
  settings: Settings;
  depth: number;
  renderChild: (child: DesignElement, settings: Settings, depth: number) => ReactNode;
}

/** Reusable component: renders its child elements in component coordinates, scaled to the element box. */
export const ComponentView = memo(function ComponentView({ el, settings, depth, renderChild }: Props) {
  const cfg = el.config as Record<string, unknown>;
  const id = typeof cfg.componentId === 'string' ? cfg.componentId : '';
  const comp = getRuntimeComponent(id);
  if (!comp) {
    return <div className="fsc-missing">Component not installed</div>;
  }
  // Depth guard: a component inside a component inside a component stops here, so cycles are safe.
  if (depth >= 2) {
    return <div className="fsc-missing" aria-hidden="true">…</div>;
  }
  const cw = Math.max(1, comp.width);
  const ch = Math.max(1, comp.height);
  const boxW = Math.max(1, el.size.width);
  const boxH = Math.max(1, el.size.height);
  const scale = Math.min(boxW / cw, boxH / ch);
  const sorted = [...comp.elements].sort((a, b) => a.z - b.z);
  return (
    <div
      className="fsc-component"
      data-component-id={comp.id}
      style={{
        position: 'relative',
        flex: 'none',
        width: cw,
        height: ch,
        transform: scale === 1 ? undefined : `scale(${scale})`,
        transformOrigin: 'center center',
      }}
    >
      {sorted.map((child) => renderChild(child, settings, depth + 1))}
    </div>
  );
});
