import { Icon } from '../components/ui';
import { HELP_DOCS_BASE, openExternalLink } from '../services/externalLink';

interface HelpCard {
  icon: string;
  title: string;
  body: string;
  steps: string[];
  link: string;
  linkLabel: string;
}

const DOCS_BASE = HELP_DOCS_BASE;

const CARDS: HelpCard[] = [
  {
    icon: 'studio',
    title: 'Build a design',
    body: 'A design is one clock screen. You place elements on it, then present it full screen.',
    steps: [
      'Open Library and pick a preset, or choose New design.',
      'In Design Studio, select an element to change its text, colour, size and position.',
      'Add clocks, dates, weather, timers or text from the Add panel.',
      'Press Save design, then press Present to see it full screen.',
    ],
    link: DOCS_BASE + 'docs/CREATIVE.md',
    linkLabel: 'Design Studio guide',
  },
  {
    icon: 'play',
    title: 'Go fullscreen',
    body: 'Clock Mode shows one design or playlist on a display with no app controls in the way.',
    steps: [
      'Press Present on a design card in Library, or use Test in Settings.',
      'Press Esc to leave Clock Mode.',
      'Move the mouse to show the small Clock Mode controls.',
      'With a playlist open, press Ctrl+Right or Ctrl+Left to move to the next or previous item.',
    ],
    link: DOCS_BASE + 'docs/ALWAYS-ON.md',
    linkLabel: 'Clock Mode guide',
  },
  {
    icon: 'monitor',
    title: 'Use displays',
    body: 'Each display can show its own design or playlist, tone and day/night schedule.',
    steps: [
      'Connect the displays, then open Settings → Display.',
      'Under Displays, choose what each screen shows.',
      'If a screen is unplugged, its design stays parked and returns when the screen comes back.',
      'Use Open clock to put a clock window on a display in the Windows app.',
    ],
    link: DOCS_BASE + 'docs/DISPLAYS.md',
    linkLabel: 'Displays guide',
  },
  {
    icon: 'library',
    title: 'Playlists',
    body: 'A playlist rotates through several designs, or changes them at set times of day.',
    steps: [
      'Open Library and choose Playlists.',
      'Create a playlist, then add designs and set their order.',
      'Choose a rotation time, or use day windows for fixed times.',
      'Assign the playlist to a display in Settings → Display.',
    ],
    link: DOCS_BASE + 'docs/PLAYLISTS.md',
    linkLabel: 'Playlists guide',
  },
  {
    icon: 'save',
    title: 'Backups and restore',
    body: 'A backup holds your designs, settings, displays, playlists, alarms and timers in one file.',
    steps: [
      'Open Settings → Storage and choose Back up now.',
      'Keep the .fscbackup file somewhere safe.',
      'To restore, choose Choose file… or drop the file on Storage.',
      'Review the preview, then choose Replace everything or Merge.',
    ],
    link: DOCS_BASE + 'docs/BACKUPS.md',
    linkLabel: 'Backup guide',
  },
  {
    icon: 'settings',
    title: 'Keys and settings',
    body: 'Every shortcut is listed in Settings → Shortcuts. You can change any key there.',
    steps: [
      'Press ? to open this Help page from anywhere outside a text box.',
      'Press Ctrl+K to open the command palette (when available).',
      'Press F1 or ? to return here.',
      'Weather units, theme, easier motion and screen-off hours live in Settings.',
    ],
    link: DOCS_BASE + 'docs/HELP.md',
    linkLabel: 'Help and keys',
  },
];

export function HelpAreasList() {
  return (
    <div className="help-grid">
      {CARDS.map((card) => (
        <section className="help-card card" key={card.title} aria-labelledby={`help-${card.icon}-${card.title.replace(/\W+/g, '-')}`}>
          <div className="help-card-head">
            <span className="help-card-icon"><Icon name={card.icon} size={19} /></span>
            <h2 className="help-card-title" id={`help-${card.icon}-${card.title.replace(/\W+/g, '-')}`}>{card.title}</h2>
          </div>
          <p className="help-card-body">{card.body}</p>
          <ol className="help-steps">
            {card.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <a
            className="help-link"
            href={card.link}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => { void openExternalLink(card.link, e); }}
          >
            {card.linkLabel} <Icon name="external" size={13} />
          </a>
        </section>
      ))}
    </div>
  );
}

export function Help() {
  return (
    <div className="page help-page">
      <div className="page-head">
        <div>
          <div className="page-eyebrow"><Icon name="help" size={13} /> Help</div>
          <h1 className="page-title">How Fullscreen Clock works</h1>
          <p className="page-sub">Short, plain steps for the things people do most. Press ? anytime to come back here.</p>
        </div>
      </div>
      <div className="help-shortcut-note hint-box">
        <Icon name="settings" size={15} />
        <div>All keys, including Ctrl+Right and Ctrl+Left to switch designs in Clock Mode, are in Settings → Shortcuts. Press ? outside a text box to open this page.</div>
      </div>
      <HelpAreasList />
    </div>
  );
}
