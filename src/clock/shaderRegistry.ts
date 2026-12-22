import type { MarketplacePluginShader, ShaderPreset } from '../schema/types';
import { sanitizeShaderGlsl } from '../services/shaderCode';

export interface ShaderDefinition {
  id: string;
  name: string;
  source: 'builtin' | 'plugin';
  pluginId?: string;
}

const AURORA = `void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  float t = u_time;
  float w1 = sin(uv.x * 3.4 + t * 0.55) * 0.5 + 0.5;
  float w2 = sin(uv.x * 5.1 - t * 0.4 + 1.3) * 0.5 + 0.5;
  float w3 = cos(uv.x * 2.2 + t * 0.3 + uv.y * 2.0) * 0.5 + 0.5;
  float band1 = smoothstep(0.55, 0.0, abs(uv.y - (0.28 + w1 * 0.32)));
  float band2 = smoothstep(0.45, 0.0, abs(uv.y - (0.5 + w2 * 0.28)));
  float band3 = smoothstep(0.65, 0.0, abs(uv.y - (0.74 - w3 * 0.2)));
  vec3 col = vec3(0.015, 0.02, 0.05);
  col += u_c1 * band1 * 0.75;
  col += u_c2 * band2 * 0.65;
  col += u_c3 * band3 * 0.55;
  float glow = exp(-length((uv - vec2(0.5, 0.42)) * vec2(1.2, 1.8)) * 2.4) * 0.25;
  col += mix(u_c2, u_c3, uv.x) * glow * u_intensity;
  col += (w1 * w2) * 0.04;
  gl_FragColor = vec4(col * (0.65 + 0.35 * u_intensity), 1.0);
}`;

const PLASMA = `void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = uv * 2.0 - 1.0;
  p.x *= u_resolution.x / max(1.0, u_resolution.y);
  float t = u_time * 0.6;
  float v = sin(p.x * 3.0 + t) + sin(p.y * 4.0 - t * 0.8) + sin((p.x + p.y) * 2.5 + t * 0.7) + sin(length(p) * 5.0 - t * 1.4);
  v = v * 0.25 + 0.5;
  vec3 col = mix(u_c1, u_c2, clamp(v, 0.0, 1.0));
  float swirl = sin(v * 6.2831 + t * 0.4) * 0.5 + 0.5;
  col = mix(col, u_c3, swirl * 0.45);
  col *= 0.55 + 0.45 * u_intensity;
  gl_FragColor = vec4(col, 1.0);
}`;

const WAVES = `void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  float t = u_time;
  float y = uv.y * 6.0 + sin(uv.x * 4.0 + t * 0.6) * 0.9 + sin(uv.x * 9.0 - t * 0.35) * 0.35;
  float lines = smoothstep(0.45, 0.95, sin(y * 3.14159) * 0.5 + 0.5);
  float depth = smoothstep(0.0, 1.0, uv.y);
  vec3 col = mix(u_c1 * 0.18, u_c2 * 0.4, depth);
  col = mix(col, u_c3, lines * (0.35 + 0.3 * sin(uv.x * 3.0 + t * 0.2)));
  col += u_c2 * exp(-abs(uv.y - 0.55) * 9.0) * 0.25 * u_intensity;
  gl_FragColor = vec4(col * (0.6 + 0.4 * u_intensity), 1.0);
}`;

const RIPPLE = `void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  float d = length(p);
  float t = u_time;
  float ring = sin(d * 28.0 - t * 2.2) * 0.5 + 0.5;
  float fade = smoothstep(0.95, 0.0, d);
  vec3 col = mix(u_c1 * 0.22, u_c2, ring * fade);
  col = mix(col, u_c3, smoothstep(0.72, 1.0, ring) * fade * 0.55);
  col += vec3(0.02, 0.025, 0.04);
  gl_FragColor = vec4(col * (0.6 + 0.4 * u_intensity), 1.0);
}`;

const NEBULA = `void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = uv * 2.0 - 1.0;
  p.x *= u_resolution.x / max(1.0, u_resolution.y);
  float t = u_time * 0.25;
  float n1 = sin(p.x * 2.3 + sin(p.y * 2.1 + t) * 1.4 + t);
  float n2 = cos(p.y * 3.1 - sin(p.x * 1.7 - t * 0.8) * 1.2 + t * 0.6);
  float cloud = smoothstep(-0.2, 1.0, n1 * 0.5 + n2 * 0.5);
  float core = exp(-length(p - vec2(0.15, 0.1)) * 2.2);
  vec3 col = vec3(0.01, 0.012, 0.03);
  col += mix(u_c1, u_c2, cloud) * cloud * 0.7;
  col += u_c3 * core * 0.55;
  vec2 sp = floor(uv * vec2(220.0, 124.0));
  float star = step(0.9975, fract(sin(dot(sp, vec2(12.9898, 78.233))) * 43758.5453));
  col += vec3(star) * (0.55 + 0.35 * sin(t * 6.0));
  gl_FragColor = vec4(col * (0.62 + 0.38 * u_intensity), 1.0);
}`;

const BUILTIN_BODIES: Record<Exclude<ShaderPreset, 'custom'>, string> = {
  aurora: AURORA,
  plasma: PLASMA,
  waves: WAVES,
  ripple: RIPPLE,
  nebula: NEBULA,
};

const BUILTIN_NAMES: Record<Exclude<ShaderPreset, 'custom'>, string> = {
  aurora: 'Aurora',
  plasma: 'Plasma',
  waves: 'Waves',
  ripple: 'Ripple',
  nebula: 'Nebula',
};

const BUILTIN_IDS = Object.keys(BUILTIN_BODIES) as Exclude<ShaderPreset, 'custom'>[];

let pluginShaders: MarketplacePluginShader[] = [];

/** Replace the plugin shader list (validates each shader; invalid entries are dropped). */
export function registerPluginShaders(shaders: MarketplacePluginShader[]): void {
  const seen = new Set<string>(BUILTIN_IDS);
  const next: MarketplacePluginShader[] = [];
  for (const raw of Array.isArray(shaders) ? shaders : []) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id.trim().toLowerCase() : '';
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id) || seen.has(id)) continue;
    const glsl = sanitizeShaderGlsl(raw.glsl);
    if (!glsl) continue;
    seen.add(id);
    next.push({ id, name: typeof raw.name === 'string' ? raw.name.slice(0, 60) : id, glsl });
    if (next.length >= 24) break;
  }
  pluginShaders = next;
}

export function listShaders(): ShaderDefinition[] {
  const out: ShaderDefinition[] = BUILTIN_IDS.map((id) => ({ id, name: BUILTIN_NAMES[id], source: 'builtin' as const }));
  for (const s of pluginShaders) out.push({ id: s.id, name: s.name, source: 'plugin' });
  return out;
}

/** Fragment body for a builtin preset id or a registered plugin shader id. */
export function getShaderBody(idOrPreset: string): string | null {
  if (!idOrPreset) return null;
  if (idOrPreset in BUILTIN_BODIES) return BUILTIN_BODIES[idOrPreset as Exclude<ShaderPreset, 'custom'>];
  const plugin = pluginShaders.find((s) => s.id === idOrPreset);
  return plugin ? plugin.glsl : null;
}
