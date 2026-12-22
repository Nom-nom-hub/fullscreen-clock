import { describe, expect, it } from 'vitest';
import { sanitizeSvg, svgToDataUrl, svgViewBox } from '../src/services/svg';
import { getShaderBody, listShaders, registerPluginShaders } from '../src/clock/shaderRegistry';
import { sanitizeShaderGlsl } from '../src/services/shaderCode';
import { resolveShaderBody } from '../src/clock/ShaderBackground';

const VALID = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffb86b"/><stop offset="100%" stop-color="#ff6b4a"/></linearGradient></defs>
  <circle cx="60" cy="60" r="48" fill="url(#g)" stroke="currentColor" stroke-width="4"/>
  <use href="#g"/>
  <title>Clock mark</title>
</svg>`;

describe('sanitizeSvg', () => {
  it('keeps a valid SVG with gradients, local url(#id) references and local href', () => {
    const out = sanitizeSvg(VALID);
    expect(out.startsWith('<svg')).toBe(true);
    expect(out).toContain('linearGradient');
    expect(out).toContain('id="g"');
    expect(out).toContain('fill="url(#g)"');
    expect(out).toContain('<use href="#g"/>');
    expect(out).toContain('stroke="currentColor"');
    expect(out).toContain('<title>Clock mark</title>');
    expect(out.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it('removes script elements and their content', () => {
    const out = sanitizeSvg('<svg viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>');
    expect(out).not.toMatch(/script/i);
    expect(out).not.toContain('alert');
    expect(out).toContain('<rect width="10" height="10"/>');
  });

  it('removes event handler attributes and javascript: URLs', () => {
    const out = sanitizeSvg('<svg onload="alert(1)"><a href="javascript:alert(2)"><circle onclick="steal()" cx="5" cy="5" r="4"/></a><image href="https://evil.example/x.png"/></svg>');
    expect(out).not.toMatch(/onload|onclick/i);
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toContain('href="https://evil');
    expect(out).not.toContain('<a');
    expect(out).not.toContain('<image');
    expect(out).toContain('<circle');
  });

  it('removes foreignObject, iframe, style elements and style attributes', () => {
    const out = sanitizeSvg('<svg><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject><style>rect{display:none}</style><iframe src="https://x"></iframe><rect style="background:url(https://evil)" width="4" height="4"/></svg>');
    expect(out).not.toMatch(/foreignObject|iframe|style|display:none/i);
    expect(out).toContain('<rect width="4" height="4"/>');
  });

  it('removes external url() paints and data:text/html links', () => {
    const out = sanitizeSvg('<svg><rect fill="url(https://evil.example/x.svg#a)" width="4" height="4"/><rect fill="url(data:text/html,<script>alert(1)</script>)" width="4" height="4"/></svg>');
    expect(out).not.toMatch(/evil|text\/html|alert/i);
    expect(out).toContain('<rect');
  });

  it('returns an empty string when there is no SVG', () => {
    expect(sanitizeSvg('')).toBe('');
    expect(sanitizeSvg('not markup')).toBe('');
    expect(sanitizeSvg('<div>hello</div>')).toBe('');
    expect(sanitizeSvg(null)).toBe('');
    expect(sanitizeSvg(42)).toBe('');
  });

  it('extracts only the first svg block and ignores content before it', () => {
    const out = sanitizeSvg('<?xml version="1.0"?><div>ignore</div><svg viewBox="0 0 4 4"><rect width="4" height="4"/></svg><p>after</p>');
    expect(out.startsWith('<svg')).toBe(true);
    expect(out).not.toContain('ignore');
    expect(out).not.toContain('after');
    expect(out.match(/<svg/g)?.length).toBe(1);
  });

  it('closes an unclosed root svg and adds the SVG namespace', () => {
    const out = sanitizeSvg('<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/>');
    expect(out).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(out.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it('drops SVG markup over the size limit', () => {
    const big = `<svg viewBox="0 0 10 10"><desc>${'x'.repeat(200000)}</desc></svg>`;
    expect(sanitizeSvg(big)).toBe('');
  });

  it('neutralizes entity declarations and comments', () => {
    const out = sanitizeSvg('<!-- <script>alert(1)</script> --><svg><rect width="2" height="2"/></svg>');
    expect(out).not.toMatch(/script|alert|<!--/i);
  });
});

describe('svgViewBox and svgToDataUrl', () => {
  it('reads the viewBox and falls back to width and height', () => {
    expect(svgViewBox('<svg viewBox="0 0 120 60">')).toEqual({ width: 120, height: 60 });
    expect(svgViewBox('<svg width="64" height="32">')).toEqual({ width: 64, height: 32 });
    expect(svgViewBox('<svg>')).toBeNull();
    expect(svgViewBox('')).toBeNull();
  });

  it('builds an encoded data URL from sanitized markup only', () => {
    const url = svgToDataUrl('<svg><script>alert(1)</script><rect width="2" height="2"/></svg>');
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(url)).not.toContain('script');
    expect(svgToDataUrl('nope')).toBe('');
  });
});

describe('shader registry', () => {
  const pluginShader = (id: string, glsl: string) => ({ id, name: `Shader ${id}`, glsl });
  const GOOD = 'void main() { vec2 uv = gl_FragCoord.xy / u_resolution.xy; gl_FragColor = vec4(u_c1 * uv.x + u_c2 * uv.y, 1.0); }';

  it('lists builtin shaders first with bodies that pass the sanitizer', () => {
    const ids = listShaders().filter((s) => s.source === 'builtin').map((s) => s.id);
    expect(ids).toEqual(['aurora', 'plasma', 'waves', 'ripple', 'nebula']);
    for (const id of ids) {
      const body = getShaderBody(id);
      expect(body, id).toBeTruthy();
      expect(sanitizeShaderGlsl(body), id).toBe(body);
    }
  });

  it('registers valid plugin shaders and drops invalid ones', () => {
    registerPluginShaders([
      pluginShader('neon-grid', GOOD),
      pluginShader('bad-loop', 'void main() { for (int i = 0; i < 4; i++) { } gl_FragColor = vec4(1.0); }'),
      pluginShader('Bad Id!', GOOD),
      pluginShader('aurora', GOOD), // collides with a builtin id
      pluginShader('short', 'void main(){}'),
    ]);
    const plugins = listShaders().filter((s) => s.source === 'plugin');
    expect(plugins.map((s) => s.id)).toEqual(['neon-grid']);
    expect(getShaderBody('neon-grid')).toBe(GOOD);
    expect(getShaderBody('bad-loop')).toBeNull();
    expect(getShaderBody('missing')).toBeNull();
    // Builtin bodies are never replaced by a plugin.
    expect(getShaderBody('aurora')).not.toBe(GOOD);
  });

  it('resolves custom shader bodies from plugin ids and inline GLSL', () => {
    registerPluginShaders([pluginShader('ink-flow', GOOD)]);
    const base = { preset: 'custom' as const, speed: 1, intensity: 1, color1: '#111111', color2: '#222222', color3: '#333333' };
    expect(resolveShaderBody({ ...base, pluginShaderId: 'ink-flow' })).toBe(GOOD);
    expect(resolveShaderBody({ ...base, glsl: GOOD })).toBe(GOOD);
    expect(resolveShaderBody({ ...base, glsl: 'alert(1)' })).toBeNull();
    expect(resolveShaderBody({ ...base, pluginShaderId: 'ink-flow', glsl: 'bad' })).toBe(GOOD);
    expect(resolveShaderBody({ ...base, preset: 'plasma' })).toBe(getShaderBody('plasma'));
    registerPluginShaders([]);
  });
});
