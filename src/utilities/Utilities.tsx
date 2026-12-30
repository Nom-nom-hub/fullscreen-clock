import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Button, Field, Icon, IconButton, NumberInput, Segmented, Select, Slider, TextInput } from '../components/ui';
import { formatCountdown, formatStopwatch, pad2 } from '../clock/format';
import { useActiveTick } from '../clock/hooks';
import { appStore, useApp } from '../store/appStore';
import { utilities, useUtilities } from '../services/timers';
import { notify, playAlarmSound, requestNotificationPermission, toast } from '../services/notify';
import { fetchWeather, formatWeatherSummary, formatWeatherTemperature, readWeatherCache } from '../services/weather';
import { goToSettings } from '../services/navigate';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type IconName = ComponentProps<typeof Icon>['name'];

function UtilCard({
  icon,
  title,
  desc,
  status,
  meta,
  wide,
  children,
}: {
  icon: IconName;
  title: string;
  desc: string;
  status: ReactNode;
  meta: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`util-card ${wide ? 'is-wide' : ''}`}>
      <header className="util-card-head">
        <div className="util-card-id">
          <span className="util-icon" aria-hidden="true"><Icon name={icon} size={18} /></span>
          <div className="util-card-text">
            <h3 className="util-title">{title}</h3>
            <p className="util-desc">{desc}</p>
          </div>
        </div>
        {status}
      </header>
      <div className="util-body">{children}</div>
      <div className="util-meta"><Icon name="sparkles" size={12} /> <span>{meta}</span></div>
    </section>
  );
}

export function Utilities() {
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-eyebrow"><Icon name="timer" size={13} /> Focus tools</div>
          <h1 className="page-title">Utilities</h1>
          <p className="page-sub">Timers, alarms and weather that stay accurate on their own and can appear on any clock.</p>
        </div>
        <div className="page-actions">
          <Button
            icon="alarm"
            onClick={async () => {
              const ok = await requestNotificationPermission();
              toast({
                title: ok ? 'Notifications are on' : 'Notifications are off',
                body: ok ? 'Alarms, countdown and pomodoro alerts will show as system notifications when the browser allows it.' : 'Your browser blocked notifications. In-app alerts still work.',
                tone: ok ? 'success' : 'warn',
              });
            }}
          >
            Enable notifications
          </Button>
        </div>
      </div>

      <div className="util-groups">
        <section className="util-group" aria-labelledby="util-group-timers">
          <div className="util-group-head">
            <h2 className="util-group-title" id="util-group-timers"><Icon name="timer" size={13} /> Timers</h2>
            <p>Run on monotonic timers and stay in sync with utility elements on your clocks.</p>
          </div>
          <div className="util-grid util-grid-timers">
            <StopwatchCard />
            <CountdownCard />
            <PomodoroCard />
          </div>
        </section>

        <section className="util-group" aria-labelledby="util-group-schedule">
          <div className="util-group-head">
            <h2 className="util-group-title" id="util-group-schedule"><Icon name="alarm" size={13} /> Schedule &amp; conditions</h2>
            <p>Set alarms for the day ahead and keep local weather ready for your designs.</p>
          </div>
          <div className="util-grid util-grid-schedule">
            <AlarmsCard />
            <WeatherCard />
          </div>
        </section>
      </div>
    </div>
  );
}

function StopwatchCard() {
  const sw = useUtilities().stopwatch;
  useActiveTick(sw.running, 43);
  const elapsed = utilities.stopwatchElapsed();
  return (
    <UtilCard
      icon="timer"
      title="Stopwatch"
      desc="Elapsed time with lap splits that stay accurate when the tab sleeps."
      status={sw.running ? <span className="badge badge-accent">Running</span> : <span className="badge">Ready</span>}
      meta="Uses the same timer as the Stopwatch element. Centiseconds stay accurate even if the tab sleeps."
    >
      <div className="util-display">
        <div className="util-readout" aria-live="off">{formatStopwatch(elapsed, true)}</div>
      </div>
      <div className="util-actions">
        <Button variant="primary" icon={sw.running ? 'pause' : 'play'} onClick={() => utilities.swToggle()}>{sw.running ? 'Pause' : sw.elapsed > 0 ? 'Resume' : 'Start'}</Button>
        <Button icon="plus" onClick={() => utilities.swLap()} disabled={!sw.running}>Lap</Button>
        <Button icon="reset" onClick={() => utilities.swReset()} disabled={!sw.running && sw.elapsed === 0}>Reset</Button>
      </div>
      {sw.laps.length > 0 ? (
        <div className="lap-list" aria-label="Laps">
          <div className="lap-row lap-row-head">
            <span>Lap</span><span>Split</span><span>Total</span>
          </div>
          {[...sw.laps].reverse().map((l) => (
            <div className="lap-row" key={l.index}>
              <span>#{pad2(l.index)}</span>
              <span>{formatStopwatch(l.split, true)}</span>
              <span>{formatStopwatch(l.total, true)}</span>
            </div>
          ))}
        </div>
      ) : null}
    </UtilCard>
  );
}

function CountdownCard() {
  const cd = useUtilities().countdown;
  useActiveTick(cd.running, 100);
  const remaining = utilities.countdownRemaining();
  const fmt = formatCountdown(remaining, { showHours: cd.durationMs >= 3600000 });
  const elapsedFrac = cd.durationMs > 0 ? 1 - remaining / cd.durationMs : 0;
  return (
    <UtilCard
      icon="clock"
      title="Countdown"
      desc="Count down to zero and get a notification when time is up."
      status={cd.finished ? <span className="badge badge-accent">Finished</span> : cd.running ? <span className="badge badge-accent">Running</span> : <span className="badge">Paused</span>}
      meta="Notifies you when time is up. Add a “Countdown” element to show it on your clock."
    >
      <div className="util-display">
        <div className="util-readout">{cd.durationMs >= 3600000 ? `${fmt.hours}:${fmt.minutes}:${fmt.seconds}` : `${fmt.minutes}:${fmt.seconds}`}</div>
        <div className="util-progress" role="presentation">
          <div className="util-progress-fill" style={{ width: `${Math.max(0, Math.min(1, elapsedFrac)) * 100}%` }} />
        </div>
      </div>
      <Field label="Duration">
        <div className="util-duration">
          <NumberInput value={Math.floor(cd.durationMs / 3600000)} min={0} max={23} suffix="h" ariaLabel="Countdown hours" onChange={(v) => utilities.cdSetDuration(v * 3600000 + Math.floor((cd.durationMs % 3600000) / 60000) * 60000 + Math.floor((cd.durationMs % 60000) / 1000) * 1000)} />
          <NumberInput value={Math.floor((cd.durationMs % 3600000) / 60000)} min={0} max={59} suffix="m" ariaLabel="Countdown minutes" onChange={(v) => utilities.cdSetDuration(Math.floor(cd.durationMs / 3600000) * 3600000 + v * 60000 + Math.floor((cd.durationMs % 60000) / 1000) * 1000)} />
          <NumberInput value={Math.floor((cd.durationMs % 60000) / 1000)} min={0} max={59} suffix="s" ariaLabel="Countdown seconds" onChange={(v) => utilities.cdSetDuration(Math.floor(cd.durationMs / 3600000) * 3600000 + Math.floor((cd.durationMs % 3600000) / 60000) * 60000 + v * 1000)} />
        </div>
      </Field>
      <div className="chips">
        {[1, 5, 10, 25, 45].map((m) => (
          <button type="button" key={m} className={`chip chip-sm ${cd.durationMs === m * 60000 ? 'is-active' : ''}`} onClick={() => utilities.cdSetDuration(m * 60000)}>{m} min</button>
        ))}
      </div>
      <div className="util-actions">
        <Button variant="primary" icon={cd.running ? 'pause' : 'play'} onClick={() => utilities.cdToggle()} disabled={cd.finished}>{cd.running ? 'Pause' : cd.remaining < cd.durationMs ? 'Resume' : 'Start'}</Button>
        <Button icon="reset" onClick={() => utilities.cdReset()} disabled={cd.remaining === cd.durationMs && !cd.running}>Reset</Button>
      </div>
    </UtilCard>
  );
}

function PomodoroCard() {
  const p = useUtilities().pomodoro;
  useActiveTick(p.running, 250);
  const remaining = utilities.pomodoroRemaining();
  const total = Math.max(0, Math.ceil(remaining / 1000));
  const labels: Record<string, string> = { work: 'Focus', short: 'Short break', long: 'Long break' };
  return (
    <UtilCard
      icon="sparkles"
      title="Pomodoro"
      desc="Focused work and breaks with automatic phase changes."
      status={<span className={`badge ${p.running ? 'badge-accent' : ''}`}>{labels[p.phase]}</span>}
      meta="Phases advance on their own and send a notification. Add a “Pomodoro” element to show it on your clock."
    >
      <div className="util-display">
        <div className="util-readout">
          {pad2(Math.floor(total / 60))}:{pad2(total % 60)}
          <small>{p.completed} done · session {p.completed + (p.phase === 'work' ? 1 : 0)}</small>
        </div>
      </div>
      <div className="util-config ins-row2">
        <Field label="Focus"><Slider value={p.workMin} min={1} max={90} step={1} suffix="m" ariaLabel="Focus minutes" onChange={(v) => utilities.pomoConfig({ workMin: v })} /></Field>
        <Field label="Short break"><Slider value={p.shortMin} min={1} max={30} step={1} suffix="m" ariaLabel="Short break minutes" onChange={(v) => utilities.pomoConfig({ shortMin: v })} /></Field>
        <Field label="Long break"><Slider value={p.longMin} min={5} max={60} step={5} suffix="m" ariaLabel="Long break minutes" onChange={(v) => utilities.pomoConfig({ longMin: v })} /></Field>
        <Field label="Long break every"><Slider value={p.intervals} min={2} max={8} step={1} ariaLabel="Sessions before long break" onChange={(v) => utilities.pomoConfig({ intervals: v })} /></Field>
      </div>
      <div className="util-actions">
        <Button variant="primary" icon={p.running ? 'pause' : 'play'} onClick={() => utilities.pomoToggle()}>{p.running ? 'Pause' : 'Start'}</Button>
        <Button icon="skip" onClick={() => utilities.pomoSkip()}>Skip</Button>
        <Button icon="reset" onClick={() => utilities.pomoReset()}>Reset</Button>
      </div>
    </UtilCard>
  );
}

function AlarmsCard() {
  const app = useApp();
  const [time, setTime] = useState('07:00');
  const [label, setLabel] = useState('');
  const [days, setDays] = useState<number[]>([]);
  const [sound, setSound] = useState('chime');
  const [error, setError] = useState('');

  const add = () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('Pick a valid time.');
      return;
    }
    appStore.addAlarm({ time, label: label.trim() || 'Alarm', days, sound: sound as 'chime' | 'beep' | 'none' });
    setLabel('');
    setDays([]);
    setError('');
    void requestNotificationPermission();
    toast({ title: 'Alarm set', body: `${time}${days.length ? ' · repeats' : ' · once'}`, tone: 'success' });
  };

  return (
    <UtilCard
      wide
      icon="alarm"
      title="Alarms"
      desc="Ring at a set time with a chime, beep or silent notification."
      status={<span className="badge">{app.alarms.filter((a) => a.enabled).length} active</span>}
      meta="Alarms use this device’s local time. Keep the app open (tray is fine) to hear them."
    >
      {app.alarms.length === 0 ? (
        <div className="util-empty">
          <Icon name="alarm" size={17} />
          <span>No alarms yet. Set one below — alarms ring with a sound, a system notification and an in-app alert.</span>
        </div>
      ) : (
        <div className="alarm-list">
          {app.alarms.map((a) => (
            <div className="alarm-row" key={a.id}>
              <div className="alarm-time">{a.time}</div>
              <div className="alarm-info">
                <div className="alarm-label">{a.label}</div>
                <div className="alarm-days">
                  {a.days.length === 0 ? 'Once' : a.days.length === 7 ? 'Every day' : [...a.days].sort().map((d) => DAY_NAMES[d]).join(' · ')} · {a.sound === 'none' ? 'Silent' : a.sound === 'beep' ? 'Beep' : 'Chime'}
                </div>
              </div>
              <Button size="sm" variant="ghost" icon={a.sound === 'none' ? 'close' : 'play'} onClick={() => playAlarmSound(a.sound)} title="Preview sound" aria-label="Preview alarm sound" />
              <button type="button" role="switch" aria-checked={a.enabled} aria-label={`${a.enabled ? 'Disable' : 'Enable'} alarm ${a.label}`} className={`toggle ${a.enabled ? 'is-on' : ''}`} onClick={() => appStore.updateAlarm(a.id, { enabled: !a.enabled })}>
                <span className="toggle-thumb" />
              </button>
              <IconButton label="Delete alarm" icon="trash" size="sm" onClick={() => appStore.deleteAlarm(a.id)} />
            </div>
          ))}
        </div>
      )}
      <div className="util-form">
        <div className="util-form-title">New alarm</div>
        <div className="alarm-form">
          <Field label="Time">
            <input className="input" type="time" value={time} aria-label="Alarm time" onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label="Label">
            <TextInput value={label} onChange={setLabel} placeholder="Wake up, Tea, Stand-up…" maxLength={60} ariaLabel="Alarm label" />
          </Field>
          <Field label="Sound">
            <Select value={sound} onChange={setSound} options={[{ value: 'chime', label: 'Chime' }, { value: 'beep', label: 'Beep' }, { value: 'none', label: 'Silent' }]} ariaLabel="Alarm sound" />
          </Field>
        </div>
        <Field label="Repeat (leave empty for a one-time alarm)">
          <div className="day-picks">
            {DAY_NAMES.map((d, i) => (
              <button type="button" key={d} className={`day-pick ${days.includes(i) ? 'is-on' : ''}`} aria-pressed={days.includes(i)} onClick={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]))}>{d}</button>
            ))}
          </div>
        </Field>
        {error ? <div className="field-hint" style={{ color: 'var(--danger)' }}>{error}</div> : null}
        <div className="util-actions">
          <Button variant="primary" icon="plus" onClick={add}>Add alarm</Button>
          <Button
            icon="skip"
            variant="ghost"
            onClick={() => {
              const a = appStore.addAlarm({ time: formatNowPlus(1), label: 'Quick test (1 min)', sound: 'chime' });
              void requestNotificationPermission();
              toast({ title: 'Test alarm set', body: `Rings at ${a.time}`, tone: 'success' });
            }}
          >
            Test in 1 minute
          </Button>
        </div>
      </div>
    </UtilCard>
  );
}

function formatNowPlus(minutes: number): string {
  const d = new Date(Date.now() + minutes * 60000);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function WeatherCard() {
  const app = useApp();
  const [data, setData] = useState(() => readWeatherCache());
  const [busy, setBusy] = useState(false);
  const w = app.settings.weather;
  const refresh = async () => {
    if (!w.enabled) {
      toast({ title: 'Weather is off', body: 'Turn it on in Settings → Weather and set your latitude and longitude.', tone: 'warn' });
      return;
    }
    setBusy(true);
    const d = await fetchWeather(w.latitude, w.longitude);
    setBusy(false);
    setData(d);
    toast({ title: d ? 'Weather updated' : 'Weather offline', body: d ? formatWeatherSummary(d, w.units) : 'No network or the service did not answer. Designs show their offline text.', tone: d ? 'success' : 'warn' });
  };
  useEffect(() => {
    if (!w.enabled || data) return;
    fetchWeather(w.latitude, w.longitude).then((d) => d && setData(d));
  }, [w.enabled, w.latitude, w.longitude, data]);
  return (
    <UtilCard
      icon="cloud"
      title="Weather"
      desc="Local conditions from Open-Meteo, ready for Weather elements."
      status={<span className={`badge ${w.enabled ? (data ? 'badge-accent' : '') : ''}`}>{!w.enabled ? 'Off' : data ? 'Online' : 'Offline'}</span>}
      meta="Optional local weather from Open-Meteo (no account, no key). When offline or turned off, Weather elements show clean fallback text instead of breaking the design."
    >
      <div className="util-display">
        <div className="util-readout is-temp">
          {data && w.enabled ? formatWeatherTemperature(data.tempC, w.units) : '—'}
          <small>{data && w.enabled ? data.label : 'No data'}</small>
        </div>
      </div>
      <div className="util-actions">
        <Button icon="reset" onClick={() => void refresh()} disabled={busy}>{busy ? 'Checking…' : 'Refresh now'}</Button>
        <Button variant="ghost" icon="settings" onClick={() => goToSettings('weather')}>Weather settings</Button>
      </div>
    </UtilCard>
  );
}

export { notify };
