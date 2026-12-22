import { memo, type ReactNode } from 'react';
import type { DesignElement, Settings } from '../schema/types';
import { contentStyle, wrapperStyle } from './style';
import { DigitalClock } from './renderers/DigitalClock';
import { AnalogClock } from './renderers/AnalogClock';
import { FlipClock } from './renderers/FlipClock';
import { BinaryClock } from './renderers/BinaryClock';
import { WordClock } from './renderers/WordClock';
import { CityLabelView, DateView, TimezoneClockView, TimezoneLabelView, UtcOffsetView } from './elements/DateTimeViews';
import { ProgressView } from './elements/ProgressView';
import { CountdownView, PomodoroView, StopwatchView, WeatherView } from './elements/UtilityViews';
import { DividerView, ShapeView, TextView } from './elements/TextShapeViews';
import { SvgView } from './elements/SvgView';
import { WidgetView } from './elements/AmbientViews';
import { AudioVizView } from './elements/AudioVizView';
import { ComponentView } from './elements/ComponentView';

interface Props {
  el: DesignElement;
  settings: Settings;
  renderId?: string;
  /** Extra scale from the timeline animation (1 = none). */
  scale?: number;
  /** Component nesting depth (0 = stage level). */
  depth?: number;
  /** False while the stage is paused offscreen or during Library scrolling. */
  playing?: boolean;
}

function renderElement(el: DesignElement, settings: Settings, depth: number, playing: boolean): ReactNode {
  switch (el.type) {
    case 'digital-clock': return <DigitalClock el={el} settings={settings} />;
    case 'analog-clock': return <AnalogClock el={el} settings={settings} />;
    case 'flip-clock': return <FlipClock el={el} settings={settings} />;
    case 'binary-clock': return <BinaryClock el={el} settings={settings} />;
    case 'word-clock': return <WordClock el={el} settings={settings} />;
    case 'date': return <DateView el={el} settings={settings} />;
    case 'timezone-label': return <TimezoneLabelView el={el} settings={settings} />;
    case 'city-label': return <CityLabelView el={el} settings={settings} />;
    case 'utc-offset': return <UtcOffsetView el={el} settings={settings} />;
    case 'timezone-clock': return <TimezoneClockView el={el} settings={settings} />;
    case 'progress': return <ProgressView el={el} settings={settings} />;
    case 'stopwatch': return <StopwatchView el={el} settings={settings} />;
    case 'countdown': return <CountdownView el={el} settings={settings} />;
    case 'pomodoro': return <PomodoroView el={el} settings={settings} />;
    case 'weather': return <WeatherView el={el} settings={settings} />;
    case 'text': return <TextView el={el} />;
    case 'divider': return <DividerView el={el} />;
    case 'shape': return <ShapeView el={el} />;
    case 'svg': return <SvgView el={el} />;
    case 'widget': return <WidgetView el={el} settings={settings} />;
    case 'audio-viz': return <AudioVizView el={el} playing={playing} />;
    case 'component':
      return (
        <ComponentView
          el={el}
          settings={settings}
          depth={depth}
          renderChild={(child, childSettings, childDepth) => renderNode(child, childSettings, 1, childDepth, playing)}
        />
      );
    default: return null;
  }
}

function renderNode(el: DesignElement, settings: Settings, scale: number, depth: number, playing = true): ReactNode {
  const fx = el.style.effects?.preset ?? 'none';
  return (
    <div
      className="fsc-el"
      data-el-id={el.id}
      data-el-type={el.type}
      data-anim={el.animation.type}
      data-dir={el.animation.direction}
      data-loop={el.animation.loop ? 'true' : 'false'}
      data-fx={fx !== 'none' ? fx : undefined}
      style={{ ...wrapperStyle(el, scale), ...(fx !== 'none' ? ({ '--fx-i': String(el.style.effects?.intensity ?? 0.6) } as Record<string, string>) : null) }}
    >
      <div className="fsc-content" style={contentStyle(el)}>
        {renderElement(el, settings, depth, playing)}
      </div>
    </div>
  );
}

/** One element on the stage. The same component is used by the editor and by Clock Mode. */
export const ElementView = memo(function ElementView({ el, settings, scale = 1, depth = 0, playing = true }: Props) {
  return <>{renderNode(el, settings, scale, depth, playing)}</>;
});
