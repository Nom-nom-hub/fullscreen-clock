import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import packageInfo from '../../package.json';
import { Button, Field, Icon, IconButton, Modal, NumberInput, Select, Segmented, Slider, TextInput, TimezoneField, Toggle } from '../components/ui';
import type { BackupMeta, ClockWindowConfig, Design, MonitorOverride, Settings as AppSettings, ShortcutMap } from '../schema/types';
import { SCHEMA_VERSION } from '../schema/types';
import { DEFAULT_SHORTCUTS, defaultNightDimmingSchedule, defaultScreenOffSchedule, newId } from '../schema/defaults';
import { appStore, useApp, type FullRestoreMode } from '../store/appStore';
import { downloadText, MAX_PORTABLE_FILE_BYTES } from '../schema/io';
import { importPortableText, planPortableImport, type ImportConflictChoice, type PortableImportPlan } from '../services/portable';
import { ImportPreviewModal } from '../components/ImportPreviewModal';
import { BackupRestoreModal } from '../components/BackupRestoreModal';
import { buildFullBackup, previewFullBackup } from '../services/fullBackup';
import { formatByteSize, type BackupInspection } from '../schema/backup';
import { dayNightKey, defaultDayNightSchedule, effectiveDesignForMonitor, localMinutes, sanitizeDayNightSchedule, scheduleForMonitor, timeOfDayPeriod } from '../services/dayNight';
import { useMinuteNow } from '../services/useMinuteNow';
import {
  NIGHT_RAMP_MAX_MINUTES,
  PIXEL_SHIFT_MAX,
  PIXEL_SHIFT_MIN,
  careDisplayKey,
  isScreenOffAt,
  nightDimLevelAt,
  nightDimmingForDisplay,
  sanitizeNightDimming,
  sanitizeScreenOff,
  screenOffForDisplay,
} from '../services/alwaysOnCare';
import { toast } from '../services/notify';
import { createSettingsSectionListener, peekSettingsSection, SETTINGS_SECTIONS, takeSettingsSection, type SettingsSectionId } from '../services/navigate';
import { ShortcutsSheet } from '../components/ShortcutsSheet';
import {
  closeClockWindow,
  focusClockWindow,
  getAppInfo,
  isDesktop,
  tryListClockWindows,
  listMonitors,
  openClockWindow,
  registerGlobalShortcuts,
  setStartup,
  writeExport,
  type AppInfo,
  type ClockWindowInfo,
  type MonitorInfo,
} from '../services/desktop';
import { checkForUpdate, installUpdate, restartApp, useUpdateState } from '../services/updater';
import { assignmentForMonitor, displayIdentity, monitorKey, savedWindowDisplayOptions, showPerMonitorUI } from '../services/monitors';
import { forgetMissingDisplay, sanitizeKnownDisplays, sanitizeParked } from '../services/displays';
import { playlistForMonitor } from '../services/playlist';
import { designOwnHourCycles } from '../clock/hourCycle';

type SectionId = SettingsSectionId;
const SECTIONS = SETTINGS_SECTIONS;

interface Props {
  onTestClock: (design: Design, monitorId: number | null) => void;
  /** Live display list from the app shell; falls back to fetching when mounted alone. */
  monitors?: MonitorInfo[];
}

export function Settings({ onTestClock, monitors: monitorsProp }: Props) {
  const app = useApp();
  const [section, setSection] = useState<SectionId>(() => {
    // Peek only: StrictMode runs this initializer twice, and an accepted
    // navigation must survive both calls. The effect below consumes it once.
    const requested = peekSettingsSection();
    return requested && SECTIONS.some((x) => x.id === requested) ? (requested as SectionId) : 'general';
  });
  const s = app.settings;
  const [localMonitors, setLocalMonitors] = useState<MonitorInfo[]>([]);
  const monitors = monitorsProp ?? localMonitors;
  const multiDisplay = showPerMonitorUI(monitors);

  useEffect(() => {
    if (monitorsProp) return;
    let alive = true;
    const refresh = () => {
      void listMonitors().then((ms) => { if (alive) setLocalMonitors(ms); }).catch(() => undefined);
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('resize', refresh);
    return () => {
      alive = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('resize', refresh);
    };
  }, [monitorsProp]);

  useEffect(() => {
    // Consume the section that opened this page (the initializer only peeked).
    const pending = takeSettingsSection();
    if (pending && SECTIONS.some((x) => x.id === pending)) setSection(pending as SectionId);
    const handler = createSettingsSectionListener((requested) => {
      if (SECTIONS.some((x) => x.id === requested)) setSection(requested as SectionId);
    });
    document.addEventListener('fsc:navigate', handler);
    return () => document.removeEventListener('fsc:navigate', handler);
  }, []);

  const defaultDesign = app.designs.find((d) => d.id === s.defaultDesignId) ?? app.designs[0];
  const designOptions = app.designs.map((d) => ({ value: d.id, label: `${d.name}${d.origin === 'builtin' ? ' · preset' : ''}` }));
  const ownFormatDesigns = app.designs.filter((d) => designOwnHourCycles(d).count > 0);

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
                        // Keep the saved setting in step with Windows: do not show it as on when the OS refused it.
                        if (ok) appStore.updateSettings({ startupLaunch: v });
                        else toast({ title: 'Startup could not be changed', body: 'Windows rejected the startup entry.', tone: 'warn' });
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
              {multiDisplay ? (
                <div className="card">
                  <h3 className="card-title">Monitors</h3>
                  <p className="card-desc">Choose which design shows on each display. You can also assign a display from the picker on every Library card. Assignments are remembered per display and survive reconnects.</p>
                  <MonitorSummary monitors={monitors} />
                </div>
              ) : null}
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

          {section === 'display' ? <DisplaysManager monitors={monitors} /> : null}

          {section === 'care' ? <CareSettings monitors={monitors} /> : null}

          {section === 'time' ? (
            <div className="card">
              <h3 className="card-title">Time</h3>
              <p className="card-desc">Clocks set to “App” follow these defaults. An element with its own hour cycle keeps it and is marked “Own format” in the Library and Studio.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Hour cycle</div>
                  <div className="setting-row-desc">12-hour clocks show AM / PM. This applies to every clock that follows the app setting.</div>
                </div>
                <div className="setting-row-ctl">
                  <Segmented value={s.time.hourCycle} onChange={(v) => appStore.updateSettings({ time: { ...s.time, hourCycle: v as '12h' | '24h' } })} options={[{ value: '24h', label: '24-hour' }, { value: '12h', label: '12-hour' }]} ariaLabel="Hour cycle" />
                </div>
              </div>
              {ownFormatDesigns.length > 0 ? (
                <div className="hint-box" style={{ marginTop: '0.6rem' }} role="note">
                  <Icon name="clock" size={15} />
                  <div>
                    {ownFormatDesigns.length} {ownFormatDesigns.length === 1 ? 'design uses its own time format' : 'designs use their own time format'} and {ownFormatDesigns.length === 1 ? 'ignores' : 'ignore'} this setting: {ownFormatDesigns.map((d) => d.name).join(', ')}. Open {ownFormatDesigns.length === 1 ? 'it' : 'them'} in Studio and choose “Use app setting” to switch {ownFormatDesigns.length === 1 ? 'it' : 'them'} back.
                  </div>
                </div>
              ) : null}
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

          {section === 'screensaver' ? (
            <div className="card">
              <h3 className="card-title">Screensaver</h3>
              <p className="card-desc">After the idle time, or when you press the screensaver hotkey, the fullscreen clock turns on. The mouse cursor is hidden. Any key or mouse movement always closes it, so it never traps you.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Enable screensaver</div>
                  <div className="setting-row-desc">Works in the main window and in the Windows clock windows. A clock window shows the design it is displaying.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.screensaver.enabled} onChange={(v) => appStore.updateSettings({ screensaver: { ...s.screensaver, enabled: v } })} label="Enable screensaver" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Start after</div>
                  <div className="setting-row-desc">Minutes without mouse or keyboard input.</div>
                </div>
                <div className="setting-row-ctl grow"><Slider value={s.screensaver.idleMinutes} min={1} max={240} step={1} suffix=" min" ariaLabel="Screensaver idle minutes" onChange={(v) => appStore.updateSettings({ screensaver: { ...s.screensaver, idleMinutes: v } })} /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">What to show</div>
                  <div className="setting-row-desc">“Fullscreen clock” shows each display’s design edge to edge. “Moving clock” drifts the design around the screen. “Blank screen” shows solid black.</div>
                </div>
                <div className="setting-row-ctl">
                  <Segmented value={s.screensaver.mode} onChange={(v) => appStore.updateSettings({ screensaver: { ...s.screensaver, mode: v as AppSettings['screensaver']['mode'] } })} options={[{ value: 'fullscreen', label: 'Fullscreen clock' }, { value: 'clock', label: 'Moving clock' }, { value: 'blank', label: 'Blank screen' }]} ariaLabel="Screensaver mode" />
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Start it now</div>
                  <div className="setting-row-desc">The screensaver hotkey ({prettyAccel(s.shortcuts.find((x) => x.id === 'screensaver')?.accel ?? 'Mod+Alt+L')}) works even when the idle timer is off. Any key or mouse movement closes it.</div>
                </div>
                <div className="setting-row-ctl">
                  <Button icon="eye" onClick={() => window.dispatchEvent(new Event('fsc:screensaver'))}>Start screensaver</Button>
                </div>
              </div>
            </div>
          ) : null}

          {section === 'performance' ? (
            <div className="card">
              <h3 className="card-title">Performance monitor</h3>
              <p className="card-desc">A small live panel shows frames per second, frame time, slow frames, JavaScript memory (when the browser exposes it) and DOM node count. It samples only while the panel is visible.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Show performance overlay</div>
                  <div className="setting-row-desc">In the app window: Library, Studio, Utilities and Settings.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.performance.showOverlay} onChange={(v) => appStore.updateSettings({ performance: { ...s.performance, showOverlay: v } })} label="Show performance overlay" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Show overlay on clock windows</div>
                  <div className="setting-row-desc">Also show the panel in Clock Mode and in Windows clock windows.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.performance.showOnClocks} onChange={(v) => appStore.updateSettings({ performance: { ...s.performance, showOnClocks: v } })} label="Show overlay on clock windows" /></div>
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

          {section === 'accessibility' ? (
            <div className="card">
              <h3 className="card-title">Accessibility</h3>
              <p className="card-desc">These options apply across the whole app. The app already supports keyboard use on every control, screen-reader labels, reduced motion and a light or dark theme.</p>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">High contrast</div>
                  <div className="setting-row-desc">Stronger text, borders and focus rings for bright rooms and low vision.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.accessibility.highContrast} onChange={(v) => appStore.updateSettings({ accessibility: { ...s.accessibility, highContrast: v } })} label="High contrast" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Larger text</div>
                  <div className="setting-row-desc">Increases the text size of the whole interface by 12.5 percent.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.accessibility.largeText} onChange={(v) => appStore.updateSettings({ accessibility: { ...s.accessibility, largeText: v } })} label="Larger text" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Underline links</div>
                  <div className="setting-row-desc">Links in text are underlined so they do not rely on colour alone.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.accessibility.underlineLinks} onChange={(v) => appStore.updateSettings({ accessibility: { ...s.accessibility, underlineLinks: v } })} label="Underline links" /></div>
              </div>
              <div className="setting-row">
                <div className="setting-row-text">
                  <div className="setting-row-label">Keyboard hints</div>
                  <div className="setting-row-desc">Shows shortcut keys next to actions that have one.</div>
                </div>
                <div className="setting-row-ctl"><Toggle checked={s.accessibility.keyboardHints} onChange={(v) => appStore.updateSettings({ accessibility: { ...s.accessibility, keyboardHints: v } })} label="Keyboard hints" /></div>
              </div>
            </div>
          ) : null}

          {section === 'storage' ? <StorageSection monitors={monitors} /> : null}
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

  const version = info?.version ?? packageInfo.version;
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
      <div className="setting-row"><div className="setting-row-text"><div className="setting-row-label">Design schema</div><div className="setting-row-desc">Version {SCHEMA_VERSION} JSON with validation, migration and safe import. Imported files never run code.</div></div></div>
      <div className="setting-row">
        <div className="setting-row-text"><div className="setting-row-label">Reset preferences</div><div className="setting-row-desc">Restores default settings. Designs, alarms and collections are not touched.</div></div>
        <div className="setting-row-ctl"><Button variant="ghost" icon="reset" onClick={() => { appStore.resetSettings(); toast({ title: 'Preferences reset', tone: 'info' }); }}>Reset</Button></div>
      </div>
    </div>
  );
}

function MonitorSummary({ monitors }: { monitors: MonitorInfo[] }) {
  const app = useApp();
  if (!showPerMonitorUI(monitors)) return null;
  const targetFor = (m: MonitorInfo): string => {
    const playlistId = playlistForMonitor(app.settings.monitors.playlists, m);
    if (playlistId && app.playlists.some((p) => p.id === playlistId)) return `playlist:${playlistId}`;
    const designId = assignmentForMonitor(app.settings.monitors.assignments, m);
    return designId ? `design:${designId}` : '';
  };
  const options = [
    { value: '', label: 'No design or playlist' },
    ...app.designs.map((d) => ({ value: `design:${d.id}`, label: d.name })),
    ...app.playlists.map((p) => ({ value: `playlist:${p.id}`, label: `Playlist · ${p.name}` })),
  ];
  return (
    <div>
      {monitors.map((m) => {
        const key = monitorKey(m);
        const target = targetFor(m);
        const playlistId = target.startsWith('playlist:') ? target.slice('playlist:'.length) : null;
        const assignedId = target.startsWith('design:') ? target.slice('design:'.length) : null;
        const assigned = app.designs.find((d) => d.id === assignedId);
        const playlist = app.playlists.find((p) => p.id === playlistId);
        return (
          <div className="setting-row" key={m.id}>
            <div className="setting-row-text">
              <div className="setting-row-label"><Icon name="monitor" size={13} /> {m.name} {m.isPrimary ? <span className="badge" style={{ marginLeft: 6 }}>Primary</span> : null}</div>
              <div className="setting-row-desc">{m.width} × {m.height} px{m.scaleFactor !== 1 ? ` · ${Math.round(m.scaleFactor * 100)}% scaling` : ''}{m.virtual ? ' · virtual slot for trying assignments in the browser' : ''}</div>
            </div>
            <div className="setting-row-ctl grow">
              <Select
                value={target}
                onChange={(v) => appStore.assignMonitorTarget(key, v)}
                options={options}
                ariaLabel={`Design or playlist for ${m.name}`}
              />
            </div>
            <span className="badge" style={{ marginLeft: 4 }}>{playlist ? `Playlist · ${playlist.name}` : assigned ? assigned.name : '—'}</span>
          </div>
        );
      })}
      {!isDesktop() && monitors.length > 1 ? (
        <div className="hint-box" style={{ marginTop: '0.6rem' }}>
          <Icon name="monitor" size={15} />
          <div>Preview displays are shown because you opened the browser with <code>?previewDisplays={monitors.length}</code>. The browser normally shows one display. In the Windows app this list shows your real monitors, and clocks open on their own displays.</div>
        </div>
      ) : null}
    </div>
  );
}

function StorageSection({ monitors }: { monitors: MonitorInfo[] }) {
  const app = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [importPlan, setImportPlan] = useState<PortableImportPlan | null>(null);
  const [importChoices, setImportChoices] = useState<Record<number, ImportConflictChoice>>({});
  const [pendingImportText, setPendingImportText] = useState<string | null>(null);
  const [backupPreview, setBackupPreview] = useState<BackupInspection | null>(null);
  const [pendingBackupText, setPendingBackupText] = useState<string | null>(null);
  const [restoreMode, setRestoreMode] = useState<FullRestoreMode>('replace');
  const [lastRestore, setLastRestore] = useState<{ note: string; repairNote: string | null } | null>(null);

  const backup = useMemo(
    () => buildFullBackup(appStore.state),
    [app.designs, app.playlists, app.collections, app.favorites, app.history, app.components, app.marketplace, app.alarms, app.settings],
  );

  const exportAll = async () => {
    setBusy(true);
    try {
      if (isDesktop()) {
        const path = await writeExport(backup.fileName, backup.text);
        if (path) {
          toast({ title: 'Full backup exported', body: `${backup.sizeLabel} · ${path}`, tone: 'success' });
          return;
        }
      }
      downloadText(backup.fileName, backup.text, 'application/json');
      toast({ title: 'Full backup exported', body: `${backup.fileName} · ${backup.sizeLabel}`, tone: 'success' });
    } catch (e) {
      toast({ title: 'Export failed', body: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const closeDialogs = () => {
    if (busy) return;
    setImportPlan(null);
    setPendingImportText(null);
    setImportChoices({});
    setBackupPreview(null);
    setPendingBackupText(null);
    setRestoreMode('replace');
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > MAX_PORTABLE_FILE_BYTES) throw new Error('File is too large (max 72 MB).');
      const text = await file.text();
      let backupLike = /\.fscbackup$/i.test(file.name);
      if (!backupLike) {
        try {
          const parsed = JSON.parse(text) as { kind?: unknown } | null;
          backupLike = !!parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.kind === 'backup';
        } catch {
          backupLike = false;
        }
      }
      if (backupLike) {
        const preview = previewFullBackup(text);
        setPendingBackupText(text);
        setBackupPreview(preview);
        setRestoreMode('replace');
        return;
      }
      const plan = planPortableImport(text, appStore);
      const initial: Record<number, ImportConflictChoice> = {};
      for (const item of plan.items) if (item.duplicate) initial[item.index] = 'keep';
      setPendingImportText(text);
      setImportChoices(initial);
      setImportPlan(plan);
    } catch (e) {
      toast({ title: 'Restore failed', body: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!pendingImportText || !importPlan) return;
    setBusy(true);
    try {
      const outcome = await importPortableText(pendingImportText, appStore, { choices: importChoices });
      const names = [...outcome.replaced, ...outcome.added].map((d) => d.name).join(', ');
      if (outcome.kind === 'bundle') {
        toast({
          title: 'Backup restored',
          body: `${outcome.added.length} added${outcome.replaced.length ? `, ${outcome.replaced.length} replaced` : ''}${outcome.skipped ? `, ${outcome.skipped} skipped` : ''}${outcome.extras ? ` · ${outcome.extras} extra items` : ''}${outcome.settingsRestored ? ' · settings restored' : ''}.`,
          tone: 'success',
        });
      } else {
        toast({
          title: outcome.importedCount === 1 ? 'Design imported' : `${outcome.importedCount} designs imported`,
          body: `${names}${outcome.skipped ? ` · ${outcome.skipped} skipped` : ''}`,
          tone: 'success',
        });
      }
      setImportPlan(null);
      setPendingImportText(null);
      setImportChoices({});
      window.dispatchEvent(new Event('fsc:refresh-monitors'));
    } catch (e) {
      toast({ title: 'Restore failed', body: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const confirmBackupRestore = async () => {
    if (!pendingBackupText || !backupPreview || !backupPreview.ok || !backupPreview.canRestore) return;
    setBusy(true);
    try {
      const outcome = await appStore.restoreFullBackup(pendingBackupText, restoreMode, { silent: true, monitors });
      if (!outcome.ok) {
        toast({ title: 'Restore failed', body: outcome.error || 'The backup could not be restored. Your current setup was kept.', tone: 'error' });
        return;
      }
      setLastRestore({ note: outcome.note, repairNote: outcome.repairNote });
      toast({
        title: outcome.mode === 'replace' ? 'Backup restored' : 'Backup merged',
        body: outcome.repairNote ? `${outcome.note} ${outcome.repairNote}` : outcome.note,
        tone: 'success',
      });
      setBackupPreview(null);
      setPendingBackupText(null);
      window.dispatchEvent(new Event('fsc:refresh-monitors'));
    } catch (e) {
      toast({ title: 'Restore failed', body: (e as Error).message || 'The backup could not be restored. Your current setup was kept.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="card backup-panel">
        <h3 className="card-title">Full backup</h3>
        <p className="card-desc">One file with everything that makes the app yours: designs, collections, playlists, per-display setup and display identities, settings, alarms and timers. It carries a clear name, the app version, the schema version and a checksum. Built-in presets ship with the app and are not included.</p>
        <div className="backup-summary" aria-label="What is in the backup">
          <div className="backup-summary-head">
            <span>What is inside</span>
            <span className="badge badge-accent">{backup.sizeLabel}</span>
          </div>
          <ul>
            {backup.summary.map((line) => <li key={line}><Icon name="check" size={13} /> {line}</li>)}
          </ul>
        </div>
        <div className="setting-row">
          <div className="setting-row-text">
            <div className="setting-row-label">Export full backup</div>
            <div className="setting-row-desc">{backup.fileName} · {backup.sizeLabel}{isDesktop() ? ' · saved in Documents / FullscreenClock / Exports' : ' · saved to your Downloads folder'}</div>
          </div>
          <div className="setting-row-ctl"><Button icon="download" variant="primary" disabled={busy} onClick={() => void exportAll()}>{busy ? 'Working…' : 'Export full backup'}</Button></div>
        </div>
        <div
          className={`backup-drop${dragOver ? ' is-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); void handleFile(e.dataTransfer.files?.[0] ?? null); }}
        >
          <span className="backup-drop-icon"><Icon name="upload" size={18} /></span>
          <div className="backup-drop-text">
            <strong>Drop a backup file here to restore it</strong>
            <span>Or choose a file. You see a preview before anything changes. Full backups (.fscbackup) can replace everything or merge; design files and older backups open the import preview.</span>
          </div>
          <Button icon="upload" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? 'Reading…' : 'Choose file…'}</Button>
          <input ref={fileRef} type="file" accept=".fscbackup,.fsc,.json,application/json" hidden onChange={(e) => { void handleFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </div>
        {lastRestore ? (
          <div className="hint-box backup-restore-note" role="status">
            <Icon name="check" size={15} />
            <div>{lastRestore.note}{lastRestore.repairNote ? ` ${lastRestore.repairNote}` : ''}</div>
          </div>
        ) : null}
        <div className="setting-row">
          <div className="setting-row-text"><div className="setting-row-label">Restore built-in presets</div><div className="setting-row-desc">Built-in presets are never overwritten by saved files. Reload them to their original state.</div></div>
          <div className="setting-row-ctl"><Button icon="reset" variant="ghost" onClick={() => { appStore.restorePreset(); toast({ title: 'Presets restored', tone: 'success' }); }}>Restore</Button></div>
        </div>
      </div>
      <BackupsCard monitors={monitors} />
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
      <ImportPreviewModal
        plan={importPlan}
        choices={importChoices}
        onChoice={(index, choice) => setImportChoices((cur) => ({ ...cur, [index]: choice }))}
        onCancel={closeDialogs}
        onConfirm={() => void confirmImport()}
        busy={busy}
      />
      <BackupRestoreModal
        preview={backupPreview}
        mode={restoreMode}
        onMode={setRestoreMode}
        onCancel={closeDialogs}
        onConfirm={() => void confirmBackupRestore()}
        busy={busy}
      />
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
  const [sheetOpen, setSheetOpen] = useState(false);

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
        const previous = appStore.state.settings.shortcuts;
        const next = previous.map((x) => (x.id === capture.id ? { ...x, accel } : x));
        appStore.updateSettings({ shortcuts: next });
        const label = capture.label;
        const register = (list: ShortcutMap[]) => {
          if (!isDesktop()) return Promise.resolve(true);
          const open = list.find((x) => x.id === 'open-clock')?.accel ?? '';
          const show = list.find((x) => x.id === 'show-app')?.accel ?? '';
          const saver = list.find((x) => x.id === 'screensaver')?.accel ?? '';
          return registerGlobalShortcuts(open, show, saver);
        };
        void register(next).then((ok) => {
          if (!ok) {
            // Windows kept the previous shortcuts, so put the saved list back too.
            appStore.updateSettings({ shortcuts: previous });
            toast({ title: 'Shortcut not changed', body: 'Windows did not accept that combination. Your previous shortcut stays active. Try another combination.', tone: 'warn' });
          } else {
            toast({ title: 'Shortcut updated', body: `${label}: ${prettyAccel(accel)}. Some combinations are reserved by Windows or the browser.`, tone: 'success' });
          }
        });
        setCapture(null);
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
      <div style={{ marginTop: '0.8rem', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
        <Button size="sm" variant="primary" icon="keyboard" onClick={() => setSheetOpen(true)}>Open full shortcuts sheet</Button>
        <Button size="sm" variant="ghost" icon="reset" onClick={() => {
          const previous = appStore.state.settings.shortcuts;
          const next = DEFAULT_SHORTCUTS.map((x) => ({ ...x }));
          appStore.updateSettings({ shortcuts: next });
          if (isDesktop()) {
            const open = next.find((x) => x.id === 'open-clock')?.accel ?? '';
            const show = next.find((x) => x.id === 'show-app')?.accel ?? '';
            const saver = next.find((x) => x.id === 'screensaver')?.accel ?? '';
            void registerGlobalShortcuts(open, show, saver).then((ok) => {
              if (!ok) {
                appStore.updateSettings({ shortcuts: previous });
                toast({ title: 'Shortcuts not reset', body: 'Windows did not accept a default global shortcut. Your previous shortcuts stay active.', tone: 'warn' });
              } else {
                toast({ title: 'Shortcuts reset', tone: 'info' });
              }
            });
          } else {
            toast({ title: 'Shortcuts reset', tone: 'info' });
          }
        }}>Reset to defaults</Button>
      </div>
      <Modal open={!!capture} title={`Shortcut · ${capture?.label ?? ''}`} onClose={() => setCapture(null)}>
        <div style={{ textAlign: 'center', padding: '1.4rem 0.5rem' }}>
          <div className="kbd" style={{ height: '2.4rem', fontSize: '0.95rem', padding: '0 1rem', marginBottom: '0.9rem' }}>{preview ? prettyAccel(preview) : 'Press the keys…'}</div>
          <div style={{ fontSize: '0.78rem' }}>Press Esc to cancel. Global shortcuts use Ctrl + Alt combinations to avoid Windows conflicts.</div>
        </div>
      </Modal>
      <ShortcutsSheet open={sheetOpen} shortcuts={app.settings.shortcuts} onClose={() => setSheetOpen(false)} />
    </div>
  );
}

function formatStamp(value: string | number): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

function backupReasonLabel(reason: string): string {
  switch (reason) {
    case 'auto':
      return 'Automatic';
    case 'manual':
      return 'Manual';
    case 'pre-restore':
      return 'Before restore';
    case 'pre-import':
      return 'Before import';
    default:
      return reason;
  }
}

function BackupsCard({ monitors }: { monitors: MonitorInfo[] }) {
  const app = useApp();
  const cfg = app.settings.backups;
  const [items, setItems] = useState<BackupMeta[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // The command palette's “Restore from a backup…” action lands here and scrolls this card into view.
  useEffect(() => {
    const onFocus = () => {
      cardRef.current?.scrollIntoView?.({ block: 'start' });
      cardRef.current?.focus?.({ preventScroll: true });
    };
    window.addEventListener('fsc:focus-backups', onFocus);
    return () => window.removeEventListener('fsc:focus-backups', onFocus);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setItems(await appStore.listBackups());
      setLoadError(null);
    } catch (e) {
      setItems([]);
      setLoadError((e as Error).message || 'The backup list could not be read.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, app.lastBackupAt]);

  const backupNow = async () => {
    setBusy(true);
    try {
      // The Settings card owns the error message for manual backups; the store stays quiet.
      const made = await appStore.createBackup('manual', { silent: true });
      if (!made) toast({ title: 'Backup failed', body: 'The backup could not be saved on this device. Free some space and try again.', tone: 'error' });
    } catch (e) {
      toast({ title: 'Backup failed', body: (e as Error).message || 'The backup could not be saved on this device.', tone: 'error' });
    } finally {
      setBusy(false);
    }
    await refresh();
  };

  const restore = async (id: string) => {
    setBusy(true);
    try {
      const ok = await appStore.restoreBackup(id, { silent: true, monitors });
      const note = appStore.takeRestoreNote();
      if (!ok) {
        toast({ title: 'Restore failed', body: 'The safety copy could not be restored. Your current setup was kept.', tone: 'error' });
      } else {
        toast({ title: 'Safety copy restored', body: note ? `Your setup was restored. ${note}` : 'Your setup was restored from the safety copy.', tone: 'success' });
        window.dispatchEvent(new Event('fsc:refresh-monitors'));
      }
    } catch (e) {
      toast({ title: 'Restore failed', body: (e as Error).message || 'The safety copy could not be restored. Your current setup was kept.', tone: 'error' });
    } finally {
      setBusy(false);
    }
    await refresh();
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      await appStore.deleteBackup(id);
    } catch (e) {
      toast({ title: 'Backup not deleted', body: (e as Error).message || 'The backup is still on this device. Try again.', tone: 'error' });
    } finally {
      setBusy(false);
    }
    await refresh();
  };

  const totalSize = items.reduce((sum, b) => sum + (Number.isFinite(b.size) ? b.size : 0), 0);
  const maxMB = Math.min(500, Math.max(1, Number.isFinite(cfg.maxTotalMB) ? cfg.maxTotalMB : 50));
  const maxBytes = maxMB * 1024 * 1024;

  return (
    <div className="card backups-card" ref={cardRef} tabIndex={-1}>
      <h3 className="card-title">Automatic safety copies</h3>
      <p className="card-desc">A full copy of your setup, taken on a timer while the app is open. Copies are capped by count and total size, so they never grow without bound. The oldest copy is removed first. A safety copy is also taken before any restore.</p>
      <div className="hint-box backup-location" role="note">
        <Icon name="save" size={15} />
        <div>{isDesktop() ? 'Stored in the app data folder on this PC, in the backups folder.' : 'In the browser build, these copies are stored in this browser’s own local storage (shared with the app; browsers usually allow about 5 MB). Export a full backup to keep a copy you can move to another device.'}</div>
      </div>
      <div className="setting-row">
        <div className="setting-row-text">
          <div className="setting-row-label">Automatic safety copies</div>
          <div className="setting-row-desc">Takes a copy on a timer after your data changes. Off means only manual copies.</div>
        </div>
        <div className="setting-row-ctl">
          <Toggle checked={cfg.auto} onChange={(v) => appStore.updateSettings({ backups: { ...cfg, auto: v } })} label="Automatic safety copies" />
        </div>
      </div>
      <div className="setting-row">
        <div className="setting-row-text">
          <div className="setting-row-label">Copy interval</div>
          <div className="setting-row-desc">Minutes between automatic copies (1 to 1440).</div>
        </div>
        <div className="setting-row-ctl grow">
          <NumberInput value={cfg.intervalMinutes} min={1} max={1440} step={1} suffix=" min" ariaLabel="Backup interval minutes" onChange={(v) => appStore.updateSettings({ backups: { ...cfg, intervalMinutes: Math.min(1440, Math.max(1, Math.round(v))) } })} />
        </div>
      </div>
      <div className="setting-row">
        <div className="setting-row-text">
          <div className="setting-row-label">Copies to keep</div>
          <div className="setting-row-desc">The oldest copy is removed when a new one passes this limit.</div>
        </div>
        <div className="setting-row-ctl grow">
          <Slider value={cfg.keep} min={1} max={50} step={1} ariaLabel="Copies to keep" onChange={(v) => appStore.updateSettings({ backups: { ...cfg, keep: Math.round(v) } })} />
        </div>
      </div>
      <div className="setting-row">
        <div className="setting-row-text">
          <div className="setting-row-label">Total size cap</div>
          <div className="setting-row-desc">Oldest copies are removed when the total passes this size (1 to 500 MB).</div>
        </div>
        <div className="setting-row-ctl grow">
          <NumberInput value={maxMB} min={1} max={500} step={1} suffix=" MB" ariaLabel="Backup total size cap" onChange={(v) => appStore.updateSettings({ backups: { ...cfg, maxTotalMB: Math.min(500, Math.max(1, Math.round(v))) } })} />
        </div>
      </div>
      <div className="setting-row">
        <div className="setting-row-text">
          <div className="setting-row-label">Back up now</div>
          <div className="setting-row-desc">{app.lastBackupAt ? `Last copy: ${formatStamp(app.lastBackupAt)}` : 'No copy has been taken yet. If saved data cannot be read, the newest readable copy is restored at start.'}</div>
        </div>
        <div className="setting-row-ctl">
          <Button icon="save" variant="primary" disabled={busy} onClick={() => void backupNow()}>Back up now</Button>
        </div>
      </div>
      <div className="backup-list-head">
        <span>{items.length} {items.length === 1 ? 'copy' : 'copies'} · {formatByteSize(totalSize)} of {formatByteSize(maxBytes)} cap</span>
        <span className="backup-list-legend">Restore uses one click. A safety copy is taken first.</span>
      </div>
      <div className="backup-list" role="list" aria-label="Saved safety copies">
        {loadError ? (
          <div className="hint-box" style={{ marginTop: '0.6rem' }} role="status">
            <Icon name="warning" size={15} />
            <div>Could not read your safety copies: {loadError}</div>
          </div>
        ) : items.length === 0 ? (
          <div className="hint-box" style={{ marginTop: '0.6rem' }}>
            <Icon name="clock" size={15} />
            <div>No safety copies yet. Press “Back up now” or wait for the next automatic copy.</div>
          </div>
        ) : (
          items.map((b) => (
            <div className="setting-row backup-row" role="listitem" key={b.id}>
              <div className="setting-row-text">
                <div className="setting-row-label">{formatStamp(b.createdAt)} <span className="badge" style={{ marginLeft: 6 }}>{backupReasonLabel(b.reason)}</span></div>
                <div className="setting-row-desc">{b.designs} design{b.designs === 1 ? '' : 's'} · {formatByteSize(b.size)}</div>
              </div>
              <div className="setting-row-ctl backup-row-actions">
                <Button size="sm" icon="reset" disabled={busy} onClick={() => void restore(b.id)}>Restore</Button>
                <IconButton label={`Delete safety copy from ${formatStamp(b.createdAt)}`} icon="trash" size="sm" disabled={busy} onClick={() => void remove(b.id)} />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const TONE_OPTIONS = [
  { value: 'auto', label: 'Match app' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

/** Always-on care: pixel shift, night dimming and screen off hours, all saved live. */
function CareSettings({ monitors: monitorsProp }: { monitors: MonitorInfo[] }) {
  const app = useApp();
  const s = app.settings;
  const minuteNow = useMinuteNow();
  const care = s.care;
  const displays: MonitorInfo[] = monitorsProp.length > 0
    ? monitorsProp
    : [{ id: 0, name: 'Primary display', width: 0, height: 0, scaleFactor: 1, isPrimary: true, x: 0, y: 0 }];
  const totalDisplays = monitorsProp.length > 0 ? monitorsProp.length : 1;

  const updateCare = (patch: Partial<AppSettings['care']>) => appStore.updateSettings({ care: { ...care, ...patch } });
  const setPixelShift = (patch: Partial<AppSettings['care']['pixelShift']>) => updateCare({ pixelShift: { ...care.pixelShift, ...patch } });
  const setNightDimming = (key: string, patch: Partial<ReturnType<typeof defaultNightDimmingSchedule>>) => {
    const current = sanitizeNightDimming(care.nightDimming?.[key] ?? nightDimmingForDisplay(care, key));
    updateCare({ nightDimming: { ...(care.nightDimming ?? {}), [key]: { ...current, ...patch } } });
  };
  const setScreenOff = (key: string, patch: Partial<ReturnType<typeof defaultScreenOffSchedule>>) => {
    const current = sanitizeScreenOff(care.screenOff?.[key] ?? screenOffForDisplay(care, key));
    updateCare({ screenOff: { ...(care.screenOff ?? {}), [key]: { ...current, ...patch } } });
  };

  return (
    <>
      <div className="card care-card">
        <h3 className="card-title"><Icon name="sparkles" size={15} /> Pixel shift</h3>
        <p className="card-desc">Nudges the whole clock by a few pixels once a minute so OLED and plasma panels do not hold a ghost image. On by default in every fullscreen clock window. Each display gets its own step phase, so monitors never shift in sync. Moves are small and stepped with a short glide, never a visible jump.</p>
        <div className="setting-row">
          <div className="setting-row-text">
            <div className="setting-row-label">Pixel shift</div>
            <div className="setting-row-desc">{care.pixelShift.enabled ? `On · moves up to ${care.pixelShift.amount} px each minute.` : 'Off · the clock stays at a fixed position.'}</div>
          </div>
          <div className="setting-row-ctl">
            <Toggle checked={care.pixelShift.enabled} onChange={(v) => setPixelShift({ enabled: v })} label="Pixel shift" />
          </div>
        </div>
        <div className="setting-row">
          <div className="setting-row-text">
            <div className="setting-row-label">Offset amount</div>
            <div className="setting-row-desc">Largest nudge in each direction. Keep it small so the layout does not look off-centre.</div>
          </div>
          <div className="setting-row-ctl grow">
            <Slider value={care.pixelShift.amount} min={PIXEL_SHIFT_MIN} max={PIXEL_SHIFT_MAX} step={1} suffix=" px" ariaLabel="Pixel shift offset amount" onChange={(v) => setPixelShift({ amount: v })} />
          </div>
        </div>
      </div>

      <div className="card care-card">
        <h3 className="card-title"><Icon name="moon" size={15} /> Night dimming</h3>
        <p className="card-desc">Dims the clock on a schedule for each display and warms the colour temperature at the same time. The ramp fades in after the start time and back out before the end time. Works with every design in both themes. Preview the target effect any time in Design Studio.</p>
        {displays.map((m) => {
          const key = careDisplayKey(m, totalDisplays);
          const schedule = nightDimmingForDisplay(care, key);
          const level = nightDimLevelAt(minuteNow, schedule);
          const sameTime = schedule.start === schedule.end;
          return (
            <div className="daynight-block" key={`dim-${key}`}>
              <div className="daynight-head">
                <div className="setting-row-text">
                  <div className="setting-row-label">
                    <Icon name="monitor" size={13} /> {m.name}
                    <span className={`badge ${schedule.enabled && level > 0 ? 'badge-accent' : ''}`} style={{ marginLeft: 6 }}>
                      {!schedule.enabled ? 'Off' : level > 0 ? `Dimming now · ${Math.round(level * 100)}% of target` : 'Scheduled'}
                    </span>
                  </div>
                  <div className="setting-row-desc">
                    {schedule.enabled
                      ? sameTime
                        ? 'Start and end are the same, so dimming stays off. Set different times to use it.'
                        : `Dim by ${Math.round(schedule.amount * 100)}% from ${schedule.start} to ${schedule.end}, with a ${schedule.rampMinutes} minute ramp. Times use this device’s local clock.`
                      : 'Night dimming is off for this display.'}
                  </div>
                </div>
                <div className="setting-row-ctl">
                  <Toggle checked={schedule.enabled} onChange={(v) => setNightDimming(key, { enabled: v })} label={`Night dimming on ${m.name}`} />
                </div>
              </div>
              <div className="daynight-grid care-time-grid">
                <div className="daynight-field">
                  <span className="od-label"><Icon name="moon" size={12} /> Dimming starts</span>
                  <input
                    className="input"
                    type="time"
                    value={schedule.start}
                    aria-label={`Dimming start time for ${m.name}`}
                    onChange={(e) => setNightDimming(key, { start: e.target.value || '22:00' })}
                  />
                </div>
                <div className="daynight-field">
                  <span className="od-label"><Icon name="sun" size={12} /> Dimming ends</span>
                  <input
                    className="input"
                    type="time"
                    value={schedule.end}
                    aria-label={`Dimming end time for ${m.name}`}
                    onChange={(e) => setNightDimming(key, { end: e.target.value || '07:00' })}
                  />
                </div>
              </div>
              <div className="care-sliders">
                <div className="daynight-field">
                  <span className="od-label">Dim by</span>
                  <Slider value={Math.round(schedule.amount * 100)} min={15} max={85} step={5} suffix="%" ariaLabel={`Night dimming amount for ${m.name}`} onChange={(v) => setNightDimming(key, { amount: v / 100 })} />
                </div>
                <div className="daynight-field">
                  <span className="od-label">Ramp</span>
                  <Slider value={schedule.rampMinutes} min={0} max={NIGHT_RAMP_MAX_MINUTES} step={1} suffix=" min" ariaLabel={`Night dimming ramp for ${m.name}`} onChange={(v) => setNightDimming(key, { rampMinutes: v })} />
                </div>
                <div className="daynight-field">
                  <span className="od-label">Warmth</span>
                  <Slider value={Math.round(schedule.warmth * 100)} min={0} max={100} step={5} suffix="%" ariaLabel={`Night dimming warmth for ${m.name}`} onChange={(v) => setNightDimming(key, { warmth: v / 100 })} />
                </div>
              </div>
              {sameTime ? (
                <div className="hint-box daynight-note">
                  <Icon name="warning" size={14} />
                  <div>Dimming start and end are the same time. Choose different times, or turn the schedule off.</div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="card care-card">
        <h3 className="card-title"><Icon name="eyeOff" size={15} /> Screen off hours</h3>
        <p className="card-desc">Blanks the clock to black during the chosen hours, so a clock left on overnight is dark instead of bright. It turns back on by itself at the end time, including after sleep. Any mouse move or key shows the clock for a minute so it never traps you, and Esc always exits.</p>
        {displays.map((m) => {
          const key = careDisplayKey(m, totalDisplays);
          const schedule = screenOffForDisplay(care, key);
          const offNow = isScreenOffAt(minuteNow, schedule);
          const sameTime = schedule.start === schedule.end;
          return (
            <div className="daynight-block" key={`off-${key}`}>
              <div className="daynight-head">
                <div className="setting-row-text">
                  <div className="setting-row-label">
                    <Icon name="monitor" size={13} /> {m.name}
                    <span className={`badge ${schedule.enabled && offNow ? 'badge-accent' : ''}`} style={{ marginLeft: 6 }}>
                      {!schedule.enabled ? 'Off' : offNow ? 'Screen off now' : 'Clock on'}
                    </span>
                  </div>
                  <div className="setting-row-desc">
                    {schedule.enabled
                      ? sameTime
                        ? 'Start and end are the same, so the screen stays on. Set different times to blank it.'
                        : `Black from ${schedule.start} to ${schedule.end}. Overnight hours work across midnight. Any input shows the clock for a minute.`
                      : 'Screen off hours are off for this display.'}
                  </div>
                </div>
                <div className="setting-row-ctl">
                  <Toggle checked={schedule.enabled} onChange={(v) => setScreenOff(key, { enabled: v })} label={`Screen off hours on ${m.name}`} />
                </div>
              </div>
              <div className="daynight-grid care-time-grid">
                <div className="daynight-field">
                  <span className="od-label"><Icon name="moon" size={12} /> Screen off at</span>
                  <input
                    className="input"
                    type="time"
                    value={schedule.start}
                    aria-label={`Screen off start time for ${m.name}`}
                    onChange={(e) => setScreenOff(key, { start: e.target.value || '23:00' })}
                  />
                </div>
                <div className="daynight-field">
                  <span className="od-label"><Icon name="sun" size={12} /> Clock on at</span>
                  <input
                    className="input"
                    type="time"
                    value={schedule.end}
                    aria-label={`Screen on time for ${m.name}`}
                    onChange={(e) => setScreenOff(key, { end: e.target.value || '07:00' })}
                  />
                </div>
              </div>
              {sameTime ? (
                <div className="hint-box daynight-note">
                  <Icon name="warning" size={14} />
                  <div>Screen off start and end are the same time. Choose different times, or turn the schedule off.</div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}

function DisplaysManager({ monitors: monitorsProp }: { monitors: MonitorInfo[] }) {
  const app = useApp();
  const s = app.settings;
  const desktop = isDesktop();
  const minuteNow = useMinuteNow();
  const [localMonitors, setLocalMonitors] = useState<MonitorInfo[]>([]);
  const monitors = monitorsProp ?? localMonitors;
  const [windows, setWindows] = useState<ClockWindowInfo[]>([]);
  const [windowError, setWindowError] = useState(false);
  const [busy, setBusy] = useState(false);
  const overrides = s.monitors.overrides ?? {};
  const saved = Array.isArray(s.windows?.saved) ? s.windows.saved : [];
  const connectedKeys = new Set(monitors.map((m) => displayIdentity(m)));
  const parked = sanitizeParked(s.monitors.parked);
  const missingDisplays = sanitizeKnownDisplays(s.monitors.knownDisplays).filter((d) => !connectedKeys.has(d.key));

  const refreshMonitors = useCallback(async () => {
    try {
      setLocalMonitors(await listMonitors());
    } catch {
      setLocalMonitors([]);
    }
  }, []);

  const refreshWindows = useCallback(async () => {
    try {
      const list = await tryListClockWindows();
      if (list === null) throw new Error('The clock windows could not be checked.');
      setWindows(list);
      setWindowError(false);
    } catch {
      setWindows([]);
      setWindowError(true);
    }
  }, []);

  useEffect(() => {
    void refreshMonitors();
    void refreshWindows();
  }, [refreshMonitors, refreshWindows]);

  const designOptions = app.designs.map((d) => ({ value: d.id, label: d.name }));
  const monitorOptions = [
    { value: '', label: 'No design or playlist' },
    ...designOptions.map((d) => ({ value: `design:${d.value}`, label: d.label })),
    ...app.playlists.map((p) => ({ value: `playlist:${p.id}`, label: `Playlist · ${p.name}` })),
  ];
  const targetForMonitor = (m: MonitorInfo): string => {
    const playlistId = playlistForMonitor(s.monitors.playlists, m);
    if (playlistId && app.playlists.some((p) => p.id === playlistId)) return `playlist:${playlistId}`;
    const designId = assignmentForMonitor(s.monitors.assignments, m);
    return designId ? `design:${designId}` : '';
  };
  const overrideFor = (key: string): MonitorOverride => overrides[key] ?? { clockTheme: 'auto', alwaysOnTop: false };

  const setOverride = (key: string, patch: Partial<MonitorOverride>) => {
    const cur = overrideFor(key);
    appStore.updateSettings({ monitors: { ...s.monitors, overrides: { ...overrides, [key]: { ...cur, ...patch } } } });
  };

  const designIdForMonitor = (m: MonitorInfo): string | null => {
    const requested = assignmentForMonitor(s.monitors.assignments, m) ?? s.defaultDesignId;
    return effectiveDesignForMonitor({
      monitor: m,
      totalMonitors: monitors.length,
      schedules: s.monitors.dayNight,
      assignments: s.monitors.assignments,
      defaultDesignId: s.defaultDesignId,
      requestedDesignId: requested,
      now: Date.now(),
      designExists: (id) => !!appStore.getDesign(id),
      playlists: s.monitors.playlists,
      playlistList: app.playlists,
    });
  };

  const setDayNight = (key: string, patch: Partial<ReturnType<typeof defaultDayNightSchedule>>) => {
    const current = sanitizeDayNightSchedule(s.monitors.dayNight?.[key] ?? defaultDayNightSchedule());
    appStore.updateSettings({
      monitors: {
        ...s.monitors,
        dayNight: { ...(s.monitors.dayNight ?? {}), [key]: { ...current, ...patch } },
      },
    });
  };

  const openOn = async (m: MonitorInfo) => {
    const designId = designIdForMonitor(m);
    if (!designId) {
      toast({ title: 'No design assigned', body: `Choose a design for ${m.name} first.`, tone: 'warn' });
      return;
    }
    if (!desktop) {
      toast({ title: 'Clock windows need the Windows app', body: 'Use Present in the Library to try the clock in this browser.', tone: 'info' });
      return;
    }
    const ov = overrideFor(monitorKey(m));
    setBusy(true);
    const label = await openClockWindow(designId, m.id, `monitor-${m.id}`, ov.clockTheme, ov.alwaysOnTop);
    setBusy(false);
    if (label) toast({ title: 'Clock opened', body: `${m.name} · ${label}`, tone: 'success' });
    else toast({ title: 'Could not open the clock window', tone: 'error' });
    await refreshWindows();
  };

  const closeOn = async (m: MonitorInfo) => {
    setBusy(true);
    for (const w of windows) {
      if (w.monitorId === m.id) await closeClockWindow(w.label);
    }
    setBusy(false);
    await refreshWindows();
  };

  const closeAny = () => {
    if (!desktop) {
      toast({ title: 'Clock windows need the Windows app', tone: 'info' });
      return;
    }
    void closeClockWindow(null).then(() => refreshWindows());
  };

  const addSaved = () => {
    const designId = s.defaultDesignId ?? app.designs[0]?.id;
    if (!designId) return;
    const cfg: ClockWindowConfig = { id: newId('win'), designId, monitorKey: null, alwaysOnTop: false, clockTheme: 'auto' };
    appStore.updateSettings({ windows: { ...s.windows, saved: [...saved, cfg] } });
  };

  const updateSaved = (id: string, patch: Partial<ClockWindowConfig>) => {
    appStore.updateSettings({ windows: { ...s.windows, saved: saved.map((w) => (w.id === id ? { ...w, ...patch } : w)) } });
  };

  const removeSaved = (id: string) => {
    appStore.updateSettings({ windows: { ...s.windows, saved: saved.filter((w) => w.id !== id) } });
  };

  const displayOptions = savedWindowDisplayOptions(monitors);
  const singleDisplay = monitors.length <= 1;

  return (
    <>
      <div className="card displays-card">
        <div className="displays-card-head">
          <div>
            <h3 className="card-title">Displays</h3>
            <p className="card-desc">Each display is remembered by its name, size and position. A design or playlist comes back to the same screen after undock, redock, a resolution change or a different port order.</p>
          </div>
          <Button size="sm" variant="ghost" icon="reset" onClick={() => { window.dispatchEvent(new Event('fsc:refresh-monitors')); void refreshMonitors(); void refreshWindows(); }}>Refresh displays</Button>
        </div>
        {monitors.length === 0 ? (
          <div className="hint-box" style={{ marginTop: '0.6rem' }}>
            <Icon name="monitor" size={15} />
            <div>No displays found yet. The app falls back to the primary display when a display is available.</div>
          </div>
        ) : (
          <div className="display-list">
            {monitors.map((m) => {
              const key = displayIdentity(m);
              const ov = overrideFor(key);
              const assignedTarget = targetForMonitor(m);
              const openHere = windows.filter((w) => w.monitorId === m.id);
              return (
                <div className={`display-row${m.virtual ? ' is-preview' : ''}`} key={key}>
                  <div className="display-row-main">
                    <span className="display-row-icon"><Icon name="monitor" size={18} /></span>
                    <div className="display-row-text">
                      <div className="display-row-name">
                        <span>{m.name}</span>
                        {m.isPrimary ? <span className="badge badge-accent">Primary</span> : null}
                        {m.virtual ? <span className="badge">Browser preview</span> : null}
                        {openHere.length ? <span className="badge">{openHere.length} clock window{openHere.length === 1 ? '' : 's'} open</span> : null}
                      </div>
                      <div className="display-row-meta">
                        {m.width} × {m.height} px{m.scaleFactor !== 1 ? ` · ${Math.round(m.scaleFactor * 100)}% scaling` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="display-row-controls">
                    <label className="display-control display-control-assign">
                      <span className="display-control-label">Assigned to</span>
                      <Select value={assignedTarget} onChange={(v) => appStore.assignMonitorTarget(key, v)} options={monitorOptions} ariaLabel={`Design or playlist for ${m.name}`} />
                    </label>
                    <label className="display-control">
                      <span className="display-control-label">Clock tone</span>
                      <Select value={ov.clockTheme} onChange={(v) => setOverride(key, { clockTheme: v as MonitorOverride['clockTheme'] })} options={TONE_OPTIONS} ariaLabel={`Clock tone for ${m.name}`} />
                    </label>
                    <div className="display-always-top">
                      <Toggle checked={!!ov.alwaysOnTop} onChange={(v) => setOverride(key, { alwaysOnTop: v })} label={`Always on top on ${m.name}`} />
                      <span>Always on top</span>
                    </div>
                    {desktop ? (
                      <div className="display-row-actions">
                        <Button size="sm" icon="play" disabled={busy} onClick={() => void openOn(m)} aria-label={`Open clock on ${m.name}`}>Open clock</Button>
                        {openHere.length ? <Button size="sm" variant="ghost" icon="close" disabled={busy} onClick={() => void closeOn(m)} aria-label={`Close clock on ${m.name}`}>Close</Button> : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {missingDisplays.map((d) => {
              const parkedTarget = parked[d.key];
              const targetId = parkedTarget?.startsWith('design:') ? parkedTarget.slice(7) : parkedTarget?.startsWith('playlist:') ? parkedTarget.slice(9) : null;
              const parkedDesign = parkedTarget?.startsWith('design:') ? app.designs.find((x) => x.id === targetId) : null;
              const parkedPlaylist = parkedTarget?.startsWith('playlist:') ? app.playlists.find((x) => x.id === targetId) : null;
              const parkedName = parkedDesign?.name ?? (parkedPlaylist ? `Playlist · ${parkedPlaylist.name}` : null);
              return (
                <div className="display-row is-missing" key={d.key}>
                  <div className="display-row-main">
                    <span className="display-row-icon"><Icon name="monitor" size={18} /></span>
                    <div className="display-row-text">
                      <div className="display-row-name">
                        <span>{d.name}</span>
                        <span className="badge">Not connected</span>
                      </div>
                      <div className="display-row-meta">
                        {d.width > 0 && d.height > 0 ? `${d.width} × ${d.height} px` : 'Saved display'}{parkedName ? ` · ${parkedName} parked` : ''}
                      </div>
                      <div className="display-row-note">
                        {parkedName ? `“${parkedName}” is parked and returns when this display reconnects.` : 'This saved display will be used again when it reconnects.'}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" icon="trash" onClick={() => appStore.updateSettings({ monitors: forgetMissingDisplay(s.monitors, d.key) })} aria-label={`Forget ${d.name}`}>Forget</Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="displays-foot">
          <div className="setting-row-text">
            <div className="setting-row-label">Follow displays automatically</div>
            <div className="setting-row-desc">Keeps designs, playlists, the screensaver and clock windows on the display they belong to. A missing display keeps its design parked for its return.</div>
          </div>
          <Toggle checked={s.monitors.reconcileOnChange ?? true} onChange={(v) => appStore.updateSettings({ monitors: { ...s.monitors, reconcileOnChange: v } })} label="Follow displays automatically" />
        </div>
        {!desktop ? (
          <div className="display-preview-note">
            <Icon name="monitor" size={14} />
            <span>{monitors.length > 1 ? 'Preview displays are shown because you opened the browser with ?previewDisplays=' + monitors.length + '. The browser normally shows one display.' : 'The browser reports one display. The Windows app lists your real monitors here and opens clocks on each one.'}</span>
          </div>
        ) : null}
      </div>

      <div className="card daynight-card">
        <h3 className="card-title">Day and night design</h3>
        <p className="card-desc">Pick a day design and a night design for each display, then set the switch hours. The app changes over on its own, including the screensaver and every open clock window on that display. Times use this device’s local clock.</p>
        {monitors.length === 0 ? (
          <div className="hint-box" style={{ marginTop: '0.6rem' }}>
            <Icon name="monitor" size={15} />
            <div>No displays found yet. Day and night designs appear when a display is available.</div>
          </div>
        ) : (
          monitors.map((m) => {
            const key = dayNightKey(m, monitors.length);
            const schedule = scheduleForMonitor(s.monitors.dayNight, m, monitors.length) ?? defaultDayNightSchedule();
            const period = timeOfDayPeriod(localMinutes(minuteNow), schedule.dayStart, schedule.nightStart);
            const onlyDay = !!schedule.dayDesignId && !schedule.nightDesignId;
            const onlyNight = !schedule.dayDesignId && !!schedule.nightDesignId;
            const sameTime = schedule.dayStart === schedule.nightStart;
            const noDesigns = !schedule.dayDesignId && !schedule.nightDesignId;
            const currentId = effectiveDesignForMonitor({
              monitor: m,
              totalMonitors: monitors.length,
              schedules: s.monitors.dayNight,
              assignments: s.monitors.assignments,
              defaultDesignId: s.defaultDesignId,
              requestedDesignId: assignmentForMonitor(s.monitors.assignments, m) ?? s.defaultDesignId,
              now: minuteNow,
              designExists: (id) => !!appStore.getDesign(id),
              playlists: s.monitors.playlists,
              playlistList: app.playlists,
            });
            const currentName = appStore.getDesign(currentId)?.name ?? 'the normal display design';
            return (
              <div className="daynight-block" key={key}>
                <div className="daynight-head">
                  <div className="setting-row-text">
                    <div className="setting-row-label">
                      <Icon name="monitor" size={13} /> {m.name}
                      {schedule.enabled ? (
                        <span className="badge badge-accent" style={{ marginLeft: 6 }}>{noDesigns ? 'Off · no designs set' : period === 'day' ? 'Day now' : 'Night now'}</span>
                      ) : (
                        <span className="badge" style={{ marginLeft: 6 }}>Off</span>
                      )}
                    </div>
                    <div className="setting-row-desc">
                      {schedule.enabled
                        ? noDesigns
                          ? 'Pick a day or night design below. Until then the normal display design shows.'
                          : `Showing ${currentName}. ${onlyDay ? 'Only the day design is set, so it shows all day and night.' : onlyNight ? 'Only the night design is set, so it shows all day and night.' : ''}`
                        : `Automatic switching is off. ${currentName} shows all day.`}
                    </div>
                  </div>
                  <div className="setting-row-ctl">
                    <Toggle checked={schedule.enabled} onChange={(v) => setDayNight(key, { enabled: v })} label={`Automatic day and night design on ${m.name}`} />
                  </div>
                </div>
                <div className="daynight-grid">
                  <div className="daynight-field">
                    <span className="od-label">Day design</span>
                    <Select
                      value={schedule.dayDesignId ?? ''}
                      onChange={(v) => setDayNight(key, { dayDesignId: v || null })}
                      options={[{ value: '', label: 'None' }, ...designOptions]}
                      ariaLabel={`Day design for ${m.name}`}
                    />
                  </div>
                  <div className="daynight-field">
                    <span className="od-label">Night design</span>
                    <Select
                      value={schedule.nightDesignId ?? ''}
                      onChange={(v) => setDayNight(key, { nightDesignId: v || null })}
                      options={[{ value: '', label: 'None' }, ...designOptions]}
                      ariaLabel={`Night design for ${m.name}`}
                    />
                  </div>
                  <div className="daynight-field">
                    <span className="od-label"><Icon name="sun" size={12} /> Day starts</span>
                    <input
                      className="input"
                      type="time"
                      value={schedule.dayStart}
                      aria-label={`Day start for ${m.name}`}
                      onChange={(e) => setDayNight(key, { dayStart: e.target.value || '07:00' })}
                    />
                  </div>
                  <div className="daynight-field">
                    <span className="od-label"><Icon name="moon" size={12} /> Night starts</span>
                    <input
                      className="input"
                      type="time"
                      value={schedule.nightStart}
                      aria-label={`Night start for ${m.name}`}
                      onChange={(e) => setDayNight(key, { nightStart: e.target.value || '19:00' })}
                    />
                  </div>
                </div>
                {sameTime && !noDesigns ? (
                  <div className="hint-box daynight-note">
                    <Icon name="warning" size={14} />
                    <div>Day and night start at the same time. The day design stays on until you set a different time.</div>
                  </div>
                ) : null}
                {onlyDay || onlyNight ? (
                  <p className="od-note daynight-note">One design is enough: the {onlyDay ? 'day' : 'night'} design shows in both periods, so the display never goes blank.</p>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <div className="card">
        <h3 className="card-title">Saved clock windows</h3>
        <p className="card-desc">{singleDisplay ? 'Saved windows reopen with the app in the Windows app. Each one has its own design, clock tone and always-on-top setting.' : 'Saved windows reopen with the app in the Windows app. Each one has its own design, display, tone and always-on-top setting.'}</p>
        <div className="setting-row">
          <div className="setting-row-text">
            <div className="setting-row-label">Restore saved windows on launch</div>
            <div className="setting-row-desc">Opens every saved clock window when the Windows app starts.</div>
          </div>
          <div className="setting-row-ctl">
            <Toggle checked={s.windows?.restoreOnLaunch ?? true} onChange={(v) => appStore.updateSettings({ windows: { ...s.windows, restoreOnLaunch: v } })} label="Restore saved windows on launch" />
          </div>
        </div>
        {saved.length === 0 ? (
          <div className="hint-box" style={{ marginTop: '0.6rem' }}>
            <Icon name="monitor" size={15} />
            <div>No saved clock windows yet. Add one here, then choose its design, display and tone.</div>
          </div>
        ) : (
          saved.map((w, i) => {
            const design = app.designs.find((d) => d.id === w.designId);
            return (
              <div className="setting-row display-manager-row" key={w.id}>
                <div className="setting-row-text">
                  <div className="setting-row-label">Saved window {i + 1} <span className="badge" style={{ marginLeft: 6 }}>{design ? design.name : 'Missing design'}</span></div>
                  <div className="setting-row-desc">{singleDisplay ? 'Design, clock tone and always-on-top.' : 'Design, display, clock tone and always-on-top.'}</div>
                </div>
                <div className="setting-row-ctl display-manager-ctl">
                  <Select value={w.designId} onChange={(v) => updateSaved(w.id, { designId: v })} options={designOptions} ariaLabel={`Design for saved window ${i + 1}`} />
                  <Select value={singleDisplay ? '' : w.monitorKey ?? ''} onChange={(v) => updateSaved(w.id, { monitorKey: v === '' ? null : v })} options={displayOptions} disabled={singleDisplay} ariaLabel={`Display for saved window ${i + 1}`} />
                  <Select value={w.clockTheme} onChange={(v) => updateSaved(w.id, { clockTheme: v as ClockWindowConfig['clockTheme'] })} options={TONE_OPTIONS} ariaLabel={`Clock tone for saved window ${i + 1}`} />
                  <Toggle checked={w.alwaysOnTop} onChange={(v) => updateSaved(w.id, { alwaysOnTop: v })} label={`Always on top for saved window ${i + 1}`} />
                  <IconButton label={`Remove saved window ${i + 1}`} icon="trash" size="sm" onClick={() => removeSaved(w.id)} />
                </div>
              </div>
            );
          })
        )}
        <div style={{ marginTop: '0.7rem' }}>
          <Button size="sm" icon="plus" onClick={addSaved}>Add saved window</Button>
        </div>
      </div>

      <div className="card">
        <h3 className="card-title">Open clock windows</h3>
        <p className="card-desc">{desktop ? 'Clock windows that are open right now, including ones opened from the Library or the tray.' : 'Clock windows are a Windows app feature. The browser has no separate windows; use Present in the Library.'}</p>
        {windowError ? (
          <div className="hint-box" style={{ marginTop: '0.6rem' }} role="status">
            <Icon name="warning" size={15} />
            <div style={{ flex: 1 }}>Open clock windows could not be checked. Try again.</div>
            <Button size="sm" variant="ghost" icon="reset" onClick={() => { void refreshWindows(); }}>Refresh</Button>
          </div>
        ) : windows.length === 0 ? (
          <div className="hint-box" style={{ marginTop: '0.6rem' }}>
            <Icon name="clock" size={15} />
            <div>No clock windows are open.</div>
          </div>
        ) : (
          windows.map((w) => (
            <div className="setting-row" key={w.label}>
              <div className="setting-row-text">
                <div className="setting-row-label">{w.label} <span className="badge" style={{ marginLeft: 6 }}>{app.designs.find((d) => d.id === w.designId)?.name ?? w.designId ?? 'Default design'}</span></div>
                <div className="setting-row-desc">{w.monitorId !== null ? monitors.find((m) => m.id === w.monitorId)?.name ?? `Display ${w.monitorId + 1}` : 'Primary display'}{w.theme ? ` · ${w.theme} tone` : ''}</div>
              </div>
              <div className="setting-row-ctl">
                <Button size="sm" icon="eye" onClick={() => { void focusClockWindow(w.label); }} aria-label={`Focus ${w.label}`}>Focus</Button>
                <IconButton label={`Close ${w.label}`} icon="close" size="sm" onClick={() => { void closeClockWindow(w.label).then(() => refreshWindows()); }} />
              </div>
            </div>
          ))
        )}
        {windows.length > 1 ? (
          <div style={{ marginTop: '0.7rem' }}>
            <Button size="sm" variant="ghost" icon="close" onClick={closeAny}>Close all clock windows</Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

export { IconButton, Field };
