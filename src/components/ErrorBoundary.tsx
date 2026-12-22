import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Last line of defence: a broken element, font or background must never leave a blank window.
 * The user can reload (designs are already saved) or reset local data if the crash repeats.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Fullscreen Clock UI error', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: '2rem', background: '#07080b', color: '#f3f5f9', fontFamily: 'Segoe UI, system-ui, sans-serif' }}>
        <div style={{ maxWidth: 460, textAlign: 'center' }}>
          <div style={{ fontSize: 12, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#ffb86b', fontWeight: 700, marginBottom: 10 }}>Fullscreen Clock</div>
          <h1 style={{ fontSize: 22, margin: '0 0 10px' }}>Something went wrong while drawing this screen</h1>
          <p style={{ color: '#a9b1c2', fontSize: 14, lineHeight: 1.5, margin: '0 0 18px' }}>
            Your saved designs are safe. Reload to continue. If this keeps happening after importing a design, reset local data and import a different file.
          </p>
          <pre style={{ textAlign: 'left', fontSize: 11, color: '#6f7789', whiteSpace: 'pre-wrap', marginBottom: 18 }}>{this.state.error.message}</pre>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button type="button" onClick={() => window.location.reload()} style={{ height: 36, padding: '0 16px', borderRadius: 8, border: 0, background: '#ffb86b', color: '#1c1106', fontWeight: 700, cursor: 'pointer' }}>
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('fsc.state.v1');
                } catch {
                  /* ignore */
                }
                window.location.href = window.location.pathname;
              }}
              style={{ height: 36, padding: '0 16px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: 'transparent', color: '#f3f5f9', fontWeight: 600, cursor: 'pointer' }}
            >
              Reset local data
            </button>
          </div>
        </div>
      </div>
    );
  }
}
