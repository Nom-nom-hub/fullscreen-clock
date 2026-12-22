#!/usr/bin/env node
/**
 * Self-test for the marketplace validator. Builds broken packages in a temp folder
 * and checks that every rule rejects them, then validates the real submissions.
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateSubmissionText, validateAll, validateShaderGlsl, ID_RE, SEMVER_RE, ELEMENT_ID_RE, SHADER_ID_RE, COMPONENT_ID_RE } from './lib.mjs';

let failures = 0;
function expect(cond, msg) {
  if (!cond) { failures++; console.error(`FAIL: ${msg}`); }
  else console.log(`ok: ${msg}`);
}

function baseDesign(overrides = {}) {
  const style = {
    fontFamily: 'sans', fontSize: 40, fontWeight: 500, fontStyle: 'normal', letterSpacing: 0, lineHeight: 1, textAlign: 'center',
    textTransform: 'none', color: '#ffffff', colorGradient: null,
    background: { enabled: false, color: 'rgba(255,255,255,0.08)', gradient: null, borderRadius: 16, paddingX: 24, paddingY: 16 },
    border: { enabled: false, width: 1, color: 'rgba(255,255,255,0.2)', radius: 16 },
    shadow: { enabled: false, x: 0, y: 8, blur: 24, spread: 0, color: 'rgba(0,0,0,0.45)' },
    glow: { enabled: false, blur: 24, color: '#ffb86b', intensity: 1 },
    outline: { enabled: false, width: 1, color: '#000000' },
    blur: 0, fill: '#ffffff', fillGradient: null, shapeRadius: 0, effects: { preset: 'none', intensity: 0.6 },
  };
  return {
    kind: 'design', id: 'test-design', name: 'Test Design', version: '1.0.0', author: 'Tester', description: 'A test design.', license: 'MIT', tags: ['test'],
    design: {
      version: 1, id: 'test-design', name: 'Test Design', description: '', family: 'Custom', origin: 'imported',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      canvas: {
        width: 1920, height: 1080,
        background: {
          type: 'solid', color: '#0b0c0f',
          gradient: { type: 'linear', angle: 135, stops: [{ color: '#000000', position: 0 }, { color: '#111111', position: 1 }] },
          image: { src: '', fit: 'cover', position: '50% 50%', blur: 0, brightness: 1, contrast: 1, saturation: 1, opacity: 1 },
          video: { src: '', fit: 'cover', loop: true, muted: true, speed: 1, start: 0, opacity: 1 },
          animated: { kind: 'aurora', speed: 1, color1: '#2a1a6b', color2: '#0e5e6f', color3: '#b83280' },
          shader: { preset: 'aurora', speed: 1, intensity: 1, color1: '#2a1a6b', color2: '#0e5e6f', color3: '#b83280' },
          overlay: { enabled: false, color: '#000000', opacity: 0.3 }, noise: 0, vignette: 0, scanlines: 0,
        },
      },
      elements: [{
        id: 'el-1', type: 'text', name: 'Text', position: { x: 960, y: 540 }, size: { width: 400, height: 60 }, rotation: 0, opacity: 1,
        visible: true, locked: false, z: 1, responsive: 'scale', style, config: { text: 'Hello' },
        animation: { type: 'none', duration: 900, delay: 0, easing: 'ease', loop: false, direction: 'up', intensity: 24 },
      }],
      theme: { accent: '#ffb86b' },
      ...overrides,
    },
  };
}

const designPath = (id) => `/tmp/marketplace-selftest/submissions/designs/${id}.json`;
const pluginPath = (id) => `/tmp/marketplace-selftest/submissions/plugins/${id}.json`;

function check(label, text, path, expectFail) {
  const res = validateSubmissionText(typeof text === 'string' ? text : JSON.stringify(text), path);
  expect(expectFail ? res.errors.length > 0 : res.errors.length === 0, `${label}${expectFail ? ` -> rejected (${res.errors[0] || 'no error!'})` : ' -> accepted'}`);
}

// Pattern sanity
expect(ID_RE.test('aurora-grid') && !ID_RE.test('Aurora Grid') && !ID_RE.test('ab'), 'id pattern');
expect(SEMVER_RE.test('1.2.3') && !SEMVER_RE.test('1.2'), 'semver pattern');
expect(ELEMENT_ID_RE.test('el-1') && SHADER_ID_RE.test('neon-grid') && COMPONENT_ID_RE.test('cmp-header-lockup'), 'element/shader/component id patterns');
expect(validateShaderGlsl('void main(){ gl_FragColor = vec4(1.0); }').length === 0, 'minimal shader accepted');
expect(validateShaderGlsl('void main(){ for (int i=0;i<3;i++){} gl_FragColor = vec4(1.0); }').length > 0, 'shader with for loop rejected');
expect(validateShaderGlsl('void main(){ while (true){} gl_FragColor = vec4(1.0); }').length > 0, 'shader with while rejected');
expect(validateShaderGlsl('#version 100\nvoid main(){ gl_FragColor = vec4(1.0); }').length > 0, 'shader with preprocessor rejected');
expect(validateShaderGlsl('void main(){ gl_FragColor = texture2D(s, v); }').length > 0, 'shader with texture sampling rejected');

// Valid package accepted
check('valid design', baseDesign(), designPath('test-design'), false);

// Bad id / filename
const badId = baseDesign(); badId.id = 'Bad_ID'; check('bad package id', badId, designPath('bad-id'), true);
check('file name mismatch', baseDesign(), designPath('other-name'), true);

// Script and handler injection
const scriptDesign = baseDesign(); scriptDesign.design.elements[0].config.text = '<script>alert(1)</script>';
check('script tag in text', scriptDesign, designPath('test-design'), true);
const jsUrl = baseDesign(); jsUrl.design.elements[0].config.text = 'javascript:alert(1)';
check('javascript: url in text', jsUrl, designPath('test-design'), true);
const handler = baseDesign(); handler.design.elements[0].config.text = 'x onerror=alert(1)';
check('inline handler in text', handler, designPath('test-design'), true);
const htmlData = baseDesign(); htmlData.design.elements[0].config.text = 'data:text/html,<b>x</b>';
check('data:text/html url', htmlData, designPath('test-design'), true);

// Design structure
const noElements = baseDesign(); noElements.design.elements = [];
check('design with no elements', noElements, designPath('test-design'), true);
const badType = baseDesign(); badType.design.elements[0].type = 'shapeclock';
check('unknown element type', badType, designPath('test-design'), true);
const builtinOrigin = baseDesign(); builtinOrigin.design.origin = 'builtin';
check('builtin origin in submission', builtinOrigin, designPath('test-design'), true);
const badSvg = baseDesign(); badSvg.design.elements[0].type = 'svg'; badSvg.design.elements[0].config = { svg: '<div>not svg</div>' };
check('svg element without svg markup', badSvg, designPath('test-design'), true);
const okSvg = baseDesign(); okSvg.design.elements[0].type = 'svg';
okSvg.design.elements[0].config = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="currentColor"/></svg>' };
check('svg element with clean markup', okSvg, designPath('test-design'), false);
const svgHandler = baseDesign(); svgHandler.design.elements[0].type = 'svg';
svgHandler.design.elements[0].config = { svg: '<svg viewBox="0 0 10 10" onload=alert(1)><circle cx="5" cy="5" r="4" fill="currentColor"/></svg>' };
check('svg markup with handler', svgHandler, designPath('test-design'), true);
const badWidget = baseDesign(); badWidget.design.elements[0].type = 'widget'; badWidget.design.elements[0].config = { widget: 'clock-of-doom' };
check('unknown widget', badWidget, designPath('test-design'), true);
const badComponent = baseDesign(); badComponent.design.elements[0].type = 'component'; badComponent.design.elements[0].config = { componentId: 'not-a-component' };
check('bad componentId', badComponent, designPath('test-design'), true);
const badImage = baseDesign(); badImage.design.canvas.background.type = 'image';
badImage.design.canvas.background.image.src = 'http://insecure.example/x.png';
check('http image background', badImage, designPath('test-design'), true);
const okImage = baseDesign(); okImage.design.canvas.background.type = 'image';
okImage.design.canvas.background.image.src = 'https://example.com/x.png';
check('https image background', okImage, designPath('test-design'), false);

// Size limit
const huge = baseDesign(); huge.design.description = 'x'.repeat(450_000);
check('oversized file', huge, designPath('test-design'), true);

// Plugin package
const plugin = {
  kind: 'plugin', id: 'test-plugin', name: 'Test Plugin', version: '1.0.0', author: 'Tester', description: 'A test plugin.', license: 'MIT', tags: ['test'],
  shaders: [{ id: 'soft-glow', name: 'Soft Glow', glsl: 'void main() { vec2 p = gl_FragCoord.xy / u_resolution.xy; gl_FragColor = vec4(u_c1 * p.x, 1.0); }' }],
  components: [{
    id: 'cmp-lockup', name: 'Lockup', width: 400, height: 100,
    elements: [baseDesign().design.elements[0]],
  }],
};
// component child element ids are validated per component; the same id is allowed in another package's element list
check('valid plugin', plugin, pluginPath('test-plugin'), false);
const badShaderPlugin = JSON.parse(JSON.stringify(plugin));
badShaderPlugin.shaders[0].glsl = 'void main(){ for (int i = 0; i < 10; i++) {} gl_FragColor = vec4(1.0); }';
check('plugin with loop shader', badShaderPlugin, pluginPath('test-plugin'), true);
const badShaderScope = JSON.parse(JSON.stringify(plugin));
badShaderScope.shaders[0].glsl = 'uniform float x; void main(){ gl_FragColor = vec4(1.0); }';
check('plugin shader declaring uniforms', badShaderScope, pluginPath('test-plugin'), true);
const badShaderId = JSON.parse(JSON.stringify(plugin));
badShaderId.shaders[0].id = 'Bad Shader';
check('plugin with bad shader id', badShaderId, pluginPath('test-plugin'), true);
const emptyPlugin = { ...plugin };
delete emptyPlugin.shaders; delete emptyPlugin.components; delete emptyPlugin.designs;
check('plugin with no contributions', emptyPlugin, pluginPath('test-plugin'), true);
const badComp = JSON.parse(JSON.stringify(plugin));
badComp.components[0].id = 'header-lockup';
check('plugin with bad component id', badComp, pluginPath('test-plugin'), true);

// Wrong folder for kind
check('design in plugins folder', baseDesign(), pluginPath('test-design'), true);

// Real submissions
const all = validateAll();
expect(all.errors.length === 0, `real submissions valid${all.errors.length ? ' -> ' + all.errors.slice(0, 3).join(' | ') : ` (${all.results.length} files)`}`);

// Duplicate id across submissions (via temp directory)
const dir = mkdtempSync(join(tmpdir(), 'fsc-market-'));
try {
  mkdirSync(join(dir, 'designs'), { recursive: true });
  mkdirSync(join(dir, 'plugins'), { recursive: true });
  writeFileSync(join(dir, 'designs', 'test-design.json'), JSON.stringify(baseDesign()));
  const dupPlugin = {
    kind: 'plugin', id: 'test-design', name: 'Clash', version: '1.0.0', author: 'Tester', description: 'Same id as a design.', license: 'MIT',
    shaders: [{ id: 'soft-glow', name: 'Soft Glow', glsl: 'void main() { gl_FragColor = vec4(u_c1, 1.0); }' }],
  };
  writeFileSync(join(dir, 'plugins', 'test-design.json'), JSON.stringify(dupPlugin));
  const res = validateAll(dir);
  expect(res.errors.some((e) => /duplicate id "test-design"/.test(e)), 'duplicate ids across files rejected');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// Anti-bloat: duplicate display names and built-in preset names (via temp directory)
const nameDir = mkdtempSync(join(tmpdir(), 'fsc-market-names-'));
try {
  mkdirSync(join(nameDir, 'designs'), { recursive: true });
  mkdirSync(join(nameDir, 'plugins'), { recursive: true });
  const named = (id, name) => { const p = baseDesign({ id, name }); p.id = id; p.name = name; return p; };
  writeFileSync(join(nameDir, 'designs', 'design-a.json'), JSON.stringify(named('design-a', 'Night Bloom')));
  writeFileSync(join(nameDir, 'designs', 'design-b.json'), JSON.stringify(named('design-b', 'night  bloom!')));
  const res = validateAll(nameDir);
  expect(res.errors.some((e) => /duplicate design name "night  bloom!"/.test(e)), `duplicate design names rejected${res.errors.some((e) => /duplicate design name/.test(e)) ? '' : ' -> ' + res.errors.slice(0, 3).join(' | ')}`);

  writeFileSync(join(nameDir, 'designs', 'design-c.json'), JSON.stringify(named('design-c', 'Midnight')));
  const res2 = validateAll(nameDir);
  expect(res2.errors.some((e) => /duplicates a built-in preset name/.test(e)), 'built-in preset names rejected');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`SELFTEST FAILED: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('PASS: marketplace validator selftest');
