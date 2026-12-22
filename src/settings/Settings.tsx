import { useEffect, useRef, useState } from 'react';
import { Button, Field, Icon, IconButton, Modal, NumberInput, Select, Segmented, Slider, TextInput, TimezoneField, Toggle } from '../components/ui';
import type { Design, Settings as AppSettings, ShortcutMap } from '../schema/types';
import { DEFAULT_SHORTCUTS } from '../schema/defaults';
import { appStore, useApp } from '../store/appStore';
import { downloadText, exportBundle, importDesignText, safeFileName } from '../schema/io';
import { toast } from '../services/notify';
import { getAppInfo, isDesktop, listMonitors, registerGlobalShortcuts, setStartup, writeExport, type AppInfo, type MonitorInfo } from '../services/desktop';
import { checkForUpdate, installUpdate, restartApp, useUpdateState } from '../services/updater';

type SectionId = 'general' | 'display' | 'time' | 'appearance' | 'performance' | 'storage' | 'shortcuts' | 'weather' | 'about';

const SECTIONS: { id: SectionId; label: string; icon: string }[] = [
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'display', label: 'Display', icon: 'monitor' },
  { id: 'time', label: 'Time', icon: 'clock' },
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'performance', label: 'Performance', icon: 'sparkles' },
  { id: 'storage', label: 'Storage', icon: 'download' },
  { id: 'shortcuts', label: 'Shortcuts', icon: 'studio' },
  { id: 'weather', label: 'Weather', icon: 'cloud' },
  { id: 'about', label: 'About', icon: 'library' },
];

interface Props {
  onTestClock: (design: Design, monitorId: number | null) => void;
}

export function Settings({ onTestClock }: Props) {
  const app = useApp();
  const [section, setSection] = useState<SectionId>('general');
  const s = app.settings;

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && detail.startsWith('settings:')) {
        const id = detail.split(':')[1] as SectionId;
        if (SECTIONS.some((x) => x.id === id)) setSection(id);
      }
    };
    document.addEventListener('fsc:navigate', handler);
    return () => document.removeEventListener('fsc:navigate', handler);
  }, []);

  const defaultDesign = app.designs.find((d) => d.id === s.defaultDesignId) ?? app.designs[0];
  const designOptions = app.designs.map((d) => ({ value: d.id, label: `${d.name}${d.origin === 'builtin' ? ' · preset' : ''}` }));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-eyebrow"><Icon name="settings" size={13} /> Preferences</div>
          <h1 className="page-title">Settings</h1>
          <p className="page-sub">Control how Fullscreen Clock starts, looks and behaves on this device. Changes save automatically.</p>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map((x) => (
            <button type="button" key={x.id} className={section === x.id ? 'is-active' : ''} aria-current={section === x.id ? 'page' : undefined} onClick={() => setSection(x.id)}>
              <Icon name={x.icon} size={15} /> {x.label}
            </button>
          ))}
        </nav>
        <div className="settings-panel">
          {section === 'general' ? (
            <>
              <div className="card">
                <h3 className="card-title">Startup</h3>
                <p className="card-desc">Choose what happens when Fullscreen Clock opens.</p>
                <div className="setting-row">
                  <div className="setting-row-text">
                    <div className="setting-row-label">Launch at sign-in</div>
                    <div className="setting-row-desc">{isDesktop() ? 'Starts quietly in the tray when you sign in to Windows.' : 'Available in the Windows app. The browser cannot register startup apps.'}</div>
                  </div>
                  <div className="setting-row-ctl">
                    <Toggle
                      checked={s.startupLaunch}
                      disabled={!isDesktop()}
                      label="Launch at sign-in"
                      onChange={async (v) => {
                        const ok = await setStartup(v);
                        appStore.updateSettings({ startupLaunch: v });
                        if (!ok) toast({ title: 'Startup could not be changed', body: 'Windows rejected the startup entry.', tone: 'warn' });
                      }}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-text">
                    <div className="setting-row-label">Default environment</div>
                    <div className="setting-row-desc">Where the app opens when launched.</div>
                  </div>
                  <div className="setting-row-ctl">
                    <Select value={s.defaultEnvironment} onChange={(v) => appStore.updateSettings({ defaultEnvironment: v as typeof s.defaultEnvironment })} options={[{ value: 'library', label: 'Design Library' }, { value: 'studio', label: 'Design Studio' }, { value: 'clock', label: 'Fullscreen Clock' }]} ariaLabel="Default environment" />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-text">
                    <div className="setting-row-label">Default design</div>
                    <div className="setting-row-desc">Used when the clock opens without a specific design (tray, global shortcut).</div>
                  </div>
                  <div className="setting-row-ctl grow">
                    <Select value={s.defaultDesignId ?? ''} onChange={(v) => appStore.updateSettings({ defaultDesignId: v || null })} options={designOptions} ariaLabel="Default design" />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-text">
                    <div className="setting-row-label">Language</div>
                    <div className="setting-row-desc">Date names and built-in word labels. App controls stay in English for now.</div>
                  </div>
                  <div className="setting-row-ctl">
                    <Select value={s.language} onChange={(v) => appStore.updateSettings({ language: v as typeof s.language })} options={[{ value: 'en', label: 'English' }, { value: 'es', label: 'Español' }, { value: 'fr', label: 'Français' }, { value: 'de', label: 'Deutsch' }]} ariaLabel="Language" />
                  </div>
                </div>
              </div>
              <div className="card">
                <h3 className="card-title">Monitors</h3>
                <p className="card-desc">Assign a design to each display in the Library (the display picker on every card). Assignments are remembered per display and survive reconnects.</p>
                <MonitorSummary />
              </div>
            </>
          ) : null}

          {section === 'display' ? (
            <div className="card">
              <h3 className="card-title">Fullscreen clock</h3>
              <p className="card-desc">These options apply to Clock Mode on every display.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Hide the mouse cursor</div>
                  <div className="setting-row-desc">The cursor and controls fade after the delay. Move the mouse to bring them back.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.fullscreen.cursorHide} onChange={(v) => appStore.updateSettings({ fullscreen: { ...s.fullscreen, cursorHide: v } })} label="Hide cursor" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Hide cursor after</div>
                  <div className="setting-row-desc">Seconds of no mouse movement.</div>
                </div>
                <div className="setting-row-ctl grow"><Slider value={s.fullscreen.cursorHideDelay} min={1} max={15} step={1} suffix="s" ariaLabel="Cursor hide delay" onChange={(v) => appStore.updateSettings({ fullscreen: { ...s.fullscreen, cursorHideDelay: v } })} /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Dim the screen when idle</div>
                  <div className="setting-row-desc">Darkens the clock overnight or in a dark room. Any move wakes it.</div>
                </div>
                <div className="setting-row-ctl grow"><Slider value={Math.round(s.fullscreen.dimming * 100)} min={0} max={90} step={5} suffix="%" ariaLabel="Idle dimming" onChange={(v) => appStore.updateSettings({ fullscreen: { ...s.fullscreen, dimming: v / 100 } })} /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Dim after</div>
                  <div className="setting-row-desc">Minutes without input. Set to 0 to never dim.</div>
                </div>
                <div className="setting-row-ctl grow"><Slider value={s.fullscreen.dimAfter} min={0} max={60} step={1} suffix=" min" ariaLabel="Dim after minutes" onChange={(v) => appStore.updateSettings({ fullscreen: { ...s.fullscreen, dimAfter: v } })} /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Always on top</div>
                  <div className="setting-row-desc">{isDesktop() ? 'Keeps the clock window above other windows.' : 'Available in the Windows app.'}</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.fullscreen.alwaysOnTop} disabled={!isDesktop()} onChange={(v) => appStore.updateSettings({ fullscreen: { ...s.fullscreen, alwaysOnTop: v } })} label="Always on top" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">When I press Esc</div>
                  <div className="setting-row-desc">There is always a clean way out of fullscreen.</div>
                </div>
                <div className="setting-row-ctl">
                  <Segmented value={s.fullscreen.escapeAction} onChange={(v) => appStore.updateSettings({ fullscreen: { ...s.fullscreen, escapeAction: v as 'exit' | 'editor' } })} options={[{ value: 'exit', label: 'Exit' }, { value: 'editor', label: 'Open Studio' }]} ariaLabel="Escape action" />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Test it now</div>
                  <div className="setting-row-desc">Opens {defaultDesign?.name ?? 'the default design'} as a fullscreen clock. Press Esc to come back.</div>
                </div>
                <div className="setting-row-ctl">
                  <Button icon="play" variant="primary" onClick={() => defaultDesign && onTestClock(defaultDesign, null)}>Open clock</Button>
                </div>
              </div>
            </div>
          ) : null}

          {section === 'time' ? (
            <div className="card">
              <h3 className="card-title">Time</h3>
              <p className="card-desc">Clocks set to “App” follow these defaults. Individual elements can override the hour cycle and timezone.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Hour cycle</div>
                  <div className="setting-row-desc">12-hour clocks show AM / PM when enabled on the element.</div>
                </div>
                <div className="setting-row-ctl">
                  <Segmented value={s.time.hourCycle} onChange={(v) => appStore.updateSettings({ time: { ...s.time, hourCycle: v as '12h' | '24h' } })} options={[{ value: '24h', label: '24-hour' }, { value: '12h', label: '12-hour' }]} ariaLabel="Hour cycle" />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Default timezone</div>
                  <div className="setting-row-desc">All clocks read the real system clock and convert with daylight saving rules. “Local time” follows this device.</div>
                </div>
                <div className="setting-row-ctl grow">
                  <TimezoneField value={s.time.timezone} onChange={(tz) => appStore.updateSettings({ time: { ...s.time, timezone: tz } })} ariaLabel="Default timezone" />
                </div>
              </div>
            </div>
          ) : null}

          {section === 'appearance' ? (
            <div className="card">
              <h3 className="card-title">Appearance</h3>
              <p className="card-desc">Dark is the default creative-tool look. Clocks can follow the app theme, or stay dark or light on their own.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">App theme</div>
                  <div className="setting-row-desc">Dark is the default creative-tool look.</div>
                </div>
                <div className="setting-row-ctl">
                  <Segmented value={s.theme} onChange={(v) => appStore.updateSettings({ theme: v as 'dark' | 'light' })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} ariaLabel="App theme" />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Clock theme</div>
                  <div className="setting-row-desc">“Match app” makes every clock follow the app theme. “Dark” or “Light” keeps all clocks in that tone. Each design keeps its layout and accents; the other tone is made from the same design. In Clock Mode, a button in the clock controls flips the tone for that session too.</div>
                </div>
                <div className="setting-row-ctl">
                  <Segmented value={s.clockTheme ?? 'auto'} onChange={(v) => appStore.updateSettings({ clockTheme: v as AppSettings['clockTheme'] })} options={[{ value: 'auto', label: 'Match app' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} ariaLabel="Clock theme" />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Interface scale</div>
                  <div className="setting-row-desc">Makes buttons and text larger or smaller across the app.</div>
                </div>
                <div className="setting-row-ctl grow"><Slider value={s.uiScale} min={0.85} max={1.25} step={0.05} suffix="×" ariaLabel="Interface scale" onChange={(v) => appStore.updateSettings({ uiScale: v })} /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Reduce motion</div>
                  <div className="setting-row-desc">Turns off element animations and animated backgrounds. Clocks still tick.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.reducedMotion} onChange={(v) => appStore.updateSettings({ reducedMotion: v })} label="Reduce motion" /></div>
              </div>
            </div>
          ) : null}

          {section === 'performance' ? (
            <div className="card">
              <h3 className="card-title">Performance</h3>
              <p className="card-desc">Fullscreen Clock draws only when the time changes, pauses work when a window is hidden, and never re-renders the whole design every frame.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Animation quality</div>
                  <div className="setting-row-desc">Lower settings turn off animated backgrounds and heavy effects.</div>
                </div>
                <div className="setting-row-ctl">
                  <Select value={s.animationQuality} onChange={(v) => appStore.updateSettings({ animationQuality: v as typeof s.animationQuality })} options={[{ value: 'full', label: 'Full' }, { value: 'balanced', label: 'Balanced' }, { value: 'low', label: 'Low (static backgrounds)' }]} ariaLabel="Animation quality" />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Frame rate limit</div>
                  <div className="setting-row-desc">Caps smooth second hands and millisecond clocks. Stepped clocks are not affected.</div>
                </div>
                <div className="setting-row-ctl">
                  <Select value={String(s.frameRateLimit)} onChange={(v) => appStore.updateSettings({ frameRateLimit: Number(v) as 30 | 60 | 120 })} options={[{ value: '30', label: '30 fps' }, { value: '60', label: '60 fps' }, { value: '120', label: '120 fps' }]} ariaLabel="Frame rate limit" />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Hidden-window behavior</div>
                  <div className="setting-row-desc">The scheduler stops when the window is hidden and resyncs to the system clock when it returns.</div>
                </div>
              </div>
            </div>
          ) : null}

          {section === 'storage' ? <StorageSection /> : null}
          {section === 'shortcuts' ? <ShortcutsSection /> : null}

          {section === 'weather' ? (
            <div className="card">
              <h3 className="card-title">Weather (optional)</h3>
              <p className="card-desc">Weather is off by default and needs no account. When it is on, Fullscreen Clock asks Open-Meteo for the current temperature at your coordinates. Offline, designs show their fallback text.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Enable live weather</div>
                  <div className="setting-row-desc">Makes one network request every 15 minutes. Nothing else leaves this device.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.weather.enabled} onChange={(v) => appStore.updateSettings({ weather: { ...s.weather, enabled: v } })} label="Enable live weather" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">City label</div>
                  <div className="setting-row-desc">Shown under the temperature.</div>
                </div>
                <div className="setting-row-ctl grow"><TextInput value={s.weather.city} onChange={(v) => appStore.updateSettings({ weather: { ...s.weather, city: v.slice(0, 40) } })} ariaLabel="Weather city label" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Latitude and longitude</div>
                  <div className="setting-row-desc">Decimal degrees. For example Madrid is 40.42, -3.70.</div>
                </div>
                <div className="setting-row-ctl grow">
                  <NumberInput value={s.weather.latitude} min={-90} max={90} step={0.01} ariaLabel="Latitude" onChange={(v) => appStore.updateSettings({ weather: { ...s.weather, latitude: v } })} />
                  <NumberInput value={s.weather.longitude} min={-180} max={180} step={0.01} ariaLabel="Longitude" onChange={(v) => appStore.updateSettings({ weather: { ...s.weather, longitude: v } })} />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Units</div>
                  <div className="setting-row-desc">Elements can override this per element.</div>
                </div>
                <div className="setting-row-ctl">
                  <Segmented value={s.weather.units} onChange={(v) => appStore.updateSettings({ weather: { ...s.weather, units: v as 'metric' | 'imperial' } })} options={[{ value: 'metric', label: '°C' }, { value: 'imperial', label: '°F' }]} ariaLabel="Weather units" />
                </div>
              </div>
            </div>
          ) : null}

          {section === 'about' ? <AboutSection /> : null}
        </div>
      </div>
    </div>
  );
}

function AboutSection() {
  const app = useApp();
  const update = useUpdateState();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const desktop = isDesktop();

  useEffect(() => {
    let cancelled = false;
    void getAppInfo().then((i) => {
      if (!cancelled) setInfo(i);
    });
    if (desktop && (update.stage === 'idle' || update.stage === 'unsupported')) void checkForUpdate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop]);

  const version = info?.version ?? '1.0.0';
  const pct = update.progress !== undefined ? Math.round(update.progress * 100) : null;
  let updateText: string;
  switch (update.stage) {
    case 'checking':
      updateText = 'Looking for a newer release on GitHub…';
      break;
    case 'current':
      updateText = `You are on the latest version (v${version}).`;
      break;
    case 'available':
      updateText = `Version ${update.version} is available. Install it now; your designs and settings stay as they are.`;
      break;
    case 'downloading':
      updateText = pct !== null ? `Downloading version ${update.version}… ${pct}%` : `Downloading version ${update.version}…`;
      break;
    case 'ready':
      updateText = `Version ${update.version} is installed. Restart the app to finish.`;
      break;
    case 'error':
      updateText = `The update check failed: ${update.error ?? 'unknown error'}`;
      break;
    case 'unsupported':
      updateText = 'You are using the web version. It always runs the latest build. The Windows app checks GitHub Releases for updates and installs them from here.';
      break;
    default:
      updateText = 'The Windows app checks GitHub Releases for a newer version when it starts, and on demand here.';
  }

  return (
    <div className="card">
      <h3 className="card-title">Fullscreen Clock {version}</h3>
      <p className="card-desc">A local-first clock design studio for Windows 10 and 11. No accounts, no cloud, no subscriptions. Works offline.</p>
      <div className="setting-row">
        <div className="setting-row-text">
          <div className="setting-row-label">Software updates</div>
          <div className="setting-row-desc">{updateText}</div>
          {update.stage === 'available' && update.notes ? (
            <div className="setting-row-desc" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{update.notes}</div>
          ) : null}
        </div>
        <div className="setting-row-ctl">
          {update.stage === 'available' ? (
            <Button variant="primary" icon="download" onClick={() => void installUpdate()}>Install update v{update.version}</Button>
          ) : null}
          {update.stage === 'ready' ? (
            <Button variant="primary" icon="reset" onClick={() => void restartApp()}>Restart to update</Button>
          ) : null}
          {update.stage === 'downloading' ? (
            <Button variant="default" icon="download" disabled>
              Downloading{pct !== null ? ` ${pct}%` : '…'}
            </Button>
          ) : null}
          {update.stage === 'checking' ? (
            <Button variant="default" icon="reset" disabled>Checking…</Button>
          ) : null}
          {desktop && ['idle', 'current', 'error'].includes(update.stage) ? (
            <Button variant="default" icon="download" onClick={() => void checkForUpdate()}>{update.stage === 'error' ? 'Try again' : 'Check for updates'}</Button>
          ) : null}
          {!desktop ? <span className="badge">Web build</span> : null}
        </div>
      </div>
      <div className="setting-row"><div className="setting-row-text"><div className="setting-row-label">Storage engine</div><div className="setting-row-desc">{app.storageName === 'sqlite' ? 'SQLite database in the app data folder. Imported assets live in the app assets folder.' : 'Browser local storage on this device. In the Windows app this is a SQLite database in the app data folder.'}</div></div></div>
      <div className="setting-row"><div className="setting-row-text"><div className="setting-row-label">Rendering engine</div><div className="setting-row-desc">One engine and one time service power Design Studio and Clock Mode. Five clock types, 18 element types, twelve built-in presets.</div></div></div>
      <div className="setting-row"><div className="setting-row-text"><div className="setting-row-label">Design schema</div><div className="setting-row-desc">Version 1 JSON with validation, migration and safe import. Imported files never run code.</div></div></div>
      <div className="setting-row">
        <div className="setting-row-text"><div className="setting-row-label">Reset preferences</div><div className="setting-row-desc">Restores default settings. Designs, alarms and collections are not touched.</div></div>
        <div className="setting-row-ctl"><Button variant="ghost" icon="reset" onClick={() => { appStore.resetSettings(); toast({ title: 'Preferences reset', tone: 'info' }); }}>Reset</Button></div>
      </div>
    </div>
  );
}

function MonitorSummary() {
  const app = useApp();
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  useEffect(() => {
    listMonitors().then(setMonitors);
  }, []);
  return (
    <div>
      {monitors.map((m) => {
        const assignedId = app.settings.monitors.assignments[String(m.id)];
        const assigned = app.designs.find((d) => d.id === assignedId);
        return (
          <div className="setting-row" key={m.id}>
            <div className="setting-row-text">
              <div className="setting-row-label"><Icon name="monitor" size={13} /> {m.name} {m.isPrimary ? <span className="badge" style={{ marginLeft: 6 }}>Primary</span> : null}</div>
              <div className="setting-row-desc">{m.width} × {m.height} px{m.scaleFactor !== 1 ? ` · ${Math.round(m.scaleFactor * 100)}% scaling` : ''}{m.virtual ? ' · virtual slot for trying assignments in the browser' : ''}</div>
            </div>
            <div className="setting-row-ctl grow">
              <Select
                value={assignedId ?? ''}
                onChange={(v) => appStore.assignMonitor(String(m.id), v || null)}
                options={[{ value: '', label: 'No design assigned' }, ...app.designs.map((d) => ({ value: d.id, label: d.name }))]}
                ariaLabel={`Design for ${m.name}`}
              />
            </div>
            <span className="badge" style={{ marginLeft: 4 }}>{assigned ? assigned.name : '—'}</span>
          </div>
        );
      })}
      {!isDesktop() ? (
        <div className="hint-box" style={{ marginTop: '0.6rem' }}>
          <Icon name="monitor" size={15} />
          <div>The browser reports one real display. Displays 2 and 3 are virtual previews so you can try different designs per monitor here. The Windows app lists your real monitors, positions each clock window on its display, and keeps working when displays connect, disconnect or change scaling.</div>
        </div>
      ) : null}
    </div>
  );
}

function StorageSection() {
  const app = useApp();
  const importRef = useRef<HTMLInputElement>(null);
  const [restoreTarget, setRestoreTarget] = useState<null | { designs: ReturnType<typeof importDesignText> }>(null);
  void restoreTarget;
  void setRestoreTarget;

  const exportAll = async () => {
    const text = exportBundle({
      designs: app.designs.filter((d) => d.origin !== 'builtin'),
      alarms: app.alarms,
      collections: app.collections,
      settings: { ...app.settings, shortcuts: app.settings.shortcuts },
    });
    const name = safeFileName('fullscreen-clock-backup', 'json');
    if (isDesktop()) {
      const path = await writeExport(name, text);
      if (path) {
        toast({ title: 'Backup exported', body: path, tone: 'success' });
        return;
      }
    }
    downloadText(name, text);
    toast({ title: 'Backup exported', body: name, tone: 'success' });
  };

  const importFile = async (file: File | null) => {
    if (!file) return;
    try {
      const res = importDesignText(await file.text());
      if (!res.ok) {
        toast({ title: 'Restore failed', body: res.error, tone: 'error' });
        return;
      }
      const added = appStore.importDesigns(res.designs, res.kind === 'bundle');
      if (res.kind === 'bundle') {
        const b = res.bundle;
        let extras = 0;
        if (Array.isArray(b.collections)) {
          for (const c of b.collections as { name?: string; designIds?: string[] }[]) {
            if (c && typeof c.name === 'string') {
              const col = appStore.createCollection(c.name);
              extras++;
              const ids = added.map((d) => d.id);
              ids.forEach((id) => appStore.toggleInCollection(col.id, id));
            }
          }
        }
        if (Array.isArray(b.alarms)) {
          for (const a of b.alarms as { time?: string; label?: string; days?: number[]; sound?: string }[]) {
            if (a && typeof a.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)) {
              appStore.addAlarm({ time: a.time, label: a.label || 'Alarm', days: Array.isArray(a.days) ? a.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [], sound: a.sound === 'beep' || a.sound === 'none' ? a.sound : 'chime' });
              extras++;
            }
          }
        }
        toast({ title: 'Backup restored', body: `${added.length} designs${extras ? ` and ${extras} extra items` : ''} added. Existing designs were kept.`, tone: 'success' });
      } else {
        toast({ title: 'Design imported', body: added.map((d) => d.name).join(', '), tone: 'success' });
      }
    } catch (e) {
      toast({ title: 'Restore failed', body: (e as Error).message, tone: 'error' });
    }
  };

  return (
    <>
      <div className="card">
        <h3 className="card-title">Where your work lives</h3>
        <p className="card-desc">Designs, alarms, collections and settings are saved on this device only.</p>
        <div className="setting-row">
          <div className="setting-row-text">
            <div className="setting-row-label">Designs and settings</div>
            <div className="setting-row-desc">{isDesktop() ? 'SQLite database: fullscreen-clock.db in the app data folder.' : 'Browser local storage. In the Windows app, the same data is stored in SQLite.'}</div>
          </div>
          <span className="badge badge-accent">{app.storageName}</span>
        </div>
        <div className="setting-row">
          <div className="setting-row-text">
            <div className="setting-row-label">Imported assets</div>
            <div className="setting-row-desc">{isDesktop() ? 'Background images are small and travel inside the design; large files are written to the app assets folder by the desktop shell.' : 'Background images are resized and embedded in the design so exports are portable. Imported fonts are kept separately.'}</div>
          </div>
          <span className="badge">app folder</span>
        </div>
        <div className="setting-row">
          <div className="setting-row-text">
            <div className="setting-row-label">Export folder</div>
            <div className="setting-row-desc">{isDesktop() ? 'Documents / FullscreenClock / Exports' : 'Downloads (set by your browser)'}</div>
          </div>
          <span className="badge">{isDesktop() ? 'Documents' : 'Downloads'}</span>
        </div>
      </div>
      <div className="card">
        <h3 className="card-title">Backup & restore</h3>
        <p className="card-desc">A backup is one JSON file with your designs, alarms, collections and settings. Built-in presets are not included; they always ship with the app.</p>
        <div className="setting-row">
          <div className="setting-row-text"><div className="setting-row-label">Export backup</div><div className="setting-row-desc">{app.designs.filter((d) => d.origin !== 'builtin').length} custom and imported designs</div></div>
          <div className="setting-row-ctl"><Button icon="download" onClick={() => void exportAll()}>Export</Button></div>
        </div>
        <div className="setting-row">
          <div className="setting-row-text"><div className="setting-row-label">Restore from backup or import a design</div><div className="setting-row-desc">Accept a backup file or a single exported design. Imported items are added; nothing you already have is overwritten.</div></div>
          <div className="setting-row-ctl"><Button icon="upload" onClick={() => importRef.current?.click()}>Choose file…</Button></div>
        </div>
        <input ref={importRef} type="file" accept=".json,application/json" hidden onChange={(e) => { void importFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        <div className="setting-row">
          <div className="setting-row-text"><div className="setting-row-label">Restore built-in presets</div><div className="setting-row-desc">Built-in presets are never overwritten by saved files. Reload them to their original state.</div></div>
          <div className="setting-row-ctl"><Button icon="reset" variant="ghost" onClick={() => { appStore.restorePreset(); toast({ title: 'Presets restored', tone: 'success' }); }}>Restore</Button></div>
        </div>
      </div>
    </>
  );
}

function accelFromEvent(e: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Mod');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  let k = e.key;
  if (k === ' ') k = 'Space';
  else if (k === 'Escape') k = 'Escape';
  else if (k === 'Delete') k = 'Delete';
  else if (k === 'Enter') k = 'Enter';
  else if (k.length === 1) k = k.toUpperCase();
  parts.push(k);
  return parts.join('+');
}

function prettyAccel(accel: string): string {
  return accel.replace(/Mod/g, 'Ctrl').replace(/\+/g, ' + ');
}

function ShortcutsSection() {
  const app = useApp();
  const [capture, setCapture] = useState<ShortcutMap | null>(null);
  const [preview, setPreview] = useState('');

  useEffect(() => {
    if (!capture) return;
    setPreview('');
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setCapture(null);
        return;
      }
      const accel = accelFromEvent(e);
      if (accel) {
        setPreview(accel);
        const next = appStore.state.settings.shortcuts.map((x) => (x.id === capture.id ? { ...x, accel } : x));
        appStore.updateSettings({ shortcuts: next });
        if (isDesktop()) {
          const open = next.find((x) => x.id === 'open-clock')?.accel ?? '';
          const show = next.find((x) => x.id === 'show-app')?.accel ?? '';
          void registerGlobalShortcuts(open, show);
        }
        setCapture(null);
        toast({ title: 'Shortcut updated', body: `${capture.label}: ${prettyAccel(accel)}. Some combinations are reserved by Windows or the browser.`, tone: 'success' });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capture]);

  return (
    <div className="card">
      <h3 className="card-title">Keyboard shortcuts</h3>
      <p className="card-desc">Click Edit, then press the new key combination. Esc cancels. Global shortcuts work anywhere in Windows from the desktop app; editor shortcuts work while Design Studio is focused.</p>
      {app.settings.shortcuts.map((sc) => (
        <div className="shortcut-row" key={sc.id}>
          <span>{sc.label}</span>
          <span className="kbd">{prettyAccel(sc.accel)}</span>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span className="badge">{sc.scope === 'global' ? 'Global' : 'Studio'}</span>
            <Button size="sm" variant="ghost" icon="edit" onClick={() => setCapture(sc)}>Edit</Button>
          </div>
        </div>
      ))}
      <div style={{ marginTop: '0.8rem' }}>
        <Button size="sm" variant="ghost" icon="reset" onClick={() => { appStore.updateSettings({ shortcuts: DEFAULT_SHORTCUTS.map((x) => ({ ...x })) }); toast({ title: 'Shortcuts reset', tone: 'info' }); }}>Reset to defaults</Button>
      </div>
      <Modal open={!!capture} title={`Shortcut · ${capture?.label ?? ''}`} onClose={() => setCapture(null)}>
        <div style={{ textAlign: 'center', padding: '1.4rem 0.5rem' }}>
          <div className="kbd" style={{ height: '2.4rem', fontSize: '0.95rem', padding: '0 1rem', marginBottom: '0.9rem' }}>{preview ? prettyAccel(preview) : 'Press the keys…'}</div>
          <div style={{ fontSize: '0.78rem' }}>Press Esc to cancel. Global shortcuts use Ctrl + Alt combinations to avoid Windows conflicts.</div>
        </div>
      </Modal>
    </div>
  );
}

export { IconButton, Field };
