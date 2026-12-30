import { memo, useEffect, useState } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { formatCountdown, formatStopwatch, pad2 } from '../format';
import { useActiveTick } from '../hooks';
import { utilities, useUtilities } from '../../services/timers';
import { fetchWeather, formatWeatherTemperature, readWeatherCache, type WeatherData } from '../../services/weather';

interface Props {
  el: DesignElement;
  settings: Settings;
}

export const StopwatchView = memo(function StopwatchView({ el }: Props) {
  const cfg = el.config as Record<string, any>;
  const state = useUtilities().stopwatch;
  const running = state.running;
  const showMs = cfg.showMilliseconds !== false;
  useActiveTick(running, showMs ? 43 : 200);
  const elapsed = utilities.stopwatchElapsed();
  return (
    <div className="fsc-utility">
      {cfg.label ? <div className="fsc-utility-label" style={{ fontSize: Math.max(8, Number(cfg.labelSize) || 14) }}>{cfg.label}</div> : null}
      <div className="fsc-utility-time">{formatStopwatch(elapsed, showMs)}</div>
    </div>
  );
});

export const CountdownView = memo(function CountdownView({ el }: Props) {
  const cfg = el.config as Record<string, any>;
  const state = useUtilities().countdown;
  useActiveTick(state.running, 100);
  const remaining = utilities.countdownRemaining();
  const fmt = formatCountdown(remaining, { showHours: !!cfg.showHours });
  return (
    <div className="fsc-utility">
      {cfg.label ? <div className="fsc-utility-label" style={{ fontSize: Math.max(8, Number(cfg.labelSize) || 14) }}>{cfg.label}</div> : null}
      <div className="fsc-utility-time" style={{ opacity: state.finished ? 1 : remaining < 10000 && state.running ? 0.85 : 1 }}>
        {remaining >= 3600000 || cfg.showHours ? `${fmt.hours}:${fmt.minutes}:${fmt.seconds}` : `${fmt.minutes}:${fmt.seconds}`}
      </div>
    </div>
  );
});

const PHASE_LABEL: Record<string, string> = { work: 'Focus', short: 'Short break', long: 'Long break' };

export const PomodoroView = memo(function PomodoroView({ el }: Props) {
  const cfg = el.config as Record<string, any>;
  const state = useUtilities().pomodoro;
  useActiveTick(state.running, 250);
  const remaining = utilities.pomodoroRemaining();
  const total = Math.max(0, Math.ceil(remaining / 1000));
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  const l = utilities.getSnapshot().stopwatch;
  void l;
  return (
    <div className="fsc-utility">
      {cfg.showLabel !== false ? <div className="fsc-utility-label" style={{ fontSize: el.style.fontSize * 0.19 }}>{PHASE_LABEL[state.phase]}</div> : null}
      <div className="fsc-utility-time">{pad2(mm)}:{pad2(ss)}</div>
      {cfg.showSession !== false ? (
        <div className="fsc-utility-label" style={{ fontSize: el.style.fontSize * 0.15, letterSpacing: '0.16em' }}>
          Session {state.completed + (state.phase === 'work' ? 1 : 0)} · {Math.max(1, Number(cfg.intervals) || 4)} before long break
        </div>
      ) : null}
    </div>
  );
});

export const WeatherView = memo(function WeatherView({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const [data, setData] = useState<WeatherData | null>(() => readWeatherCache());
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const w = settings.weather;
    if (!w.enabled) {
      setChecked(true);
      return;
    }
    const load = () => {
      fetchWeather(w.latitude, w.longitude).then((d) => {
        if (cancelled) return;
        setData(d);
        setChecked(true);
      });
    };
    load();
    const t = window.setInterval(load, 15 * 60000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [settings.weather.enabled, settings.weather.latitude, settings.weather.longitude]);

  if (!data || (!settings.weather.enabled && !checked)) {
    return (
      <div className="fsc-weather fsc-weather-offline">
        <span className="fsc-weather-offline-text">{cfg.fallback || '--°  Offline'}</span>
      </div>
    );
  }
  // The app-wide Weather unit is the single source of truth for every Weather element.
  const temp = formatWeatherTemperature(data.tempC, settings.weather.units);
  return (
    <div className="fsc-weather">
      {cfg.showIcon !== false ? <span className="fsc-weather-icon" style={{ fontSize: '0.9em' }}>{data.icon}</span> : null}
      <div className="fsc-weather-main">
        <span className="fsc-weather-temp">{temp}</span>
        <span className="fsc-weather-meta" style={{ fontSize: '0.26em' }}>
          {cfg.city || settings.weather.city}
          {cfg.showFeels ? ` · ${data.label}` : ''}
        </span>
      </div>
    </div>
  );
});
