/**
 * Custom fragment shader rules, shared by the WebGL renderer and the marketplace validator.
 *
 * A custom shader is a small GLSL ES 1.00 fragment body with `void main()` that writes
 * `gl_FragColor`. The app wraps it with SHADER_HEADER, which provides these uniforms:
 *   u_resolution (canvas size in px), u_time (seconds), u_c1, u_c2, u_c3 (colors, 0..1),
 *   u_intensity (0..2).
 * Loops, preprocessor lines and texture lookups are rejected so one shader can never
 * lock up the GPU or read outside data.
 */

export const SHADER_HEADER = `precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform float u_intensity;
`;

const FORBIDDEN = [
  { re: /#/, label: 'preprocessor lines' },
  { re: /\bwhile\b/, label: 'while loops' },
  { re: /\bfor\b/, label: 'for loops' },
  { re: /\bsampler(?:2D|Cube)?\b/, label: 'texture samplers' },
  { re: /\btexture(?:2D|Cube)?\s*\(/, label: 'texture lookups' },
  { re: /\bdiscard\b/, label: 'discard' },
  { re: /\buniform\b/, label: 'uniform declarations' },
  { re: /\bvarying\b/, label: 'varying declarations' },
  { re: /\battribute\b/, label: 'attribute declarations' },
  { re: /\bprecision\b/, label: 'precision declarations' },
  { re: /\blayout\b/, label: 'layout qualifiers' },
];

/** Wrap a validated fragment body with the app's uniform header. */
export function wrapFragmentShader(body: string): string {
  return `${SHADER_HEADER}\n${body.trim()}\n`;
}

/** Return a clean fragment body, or null when the source is missing or uses forbidden features. */
export function sanitizeShaderGlsl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (text.length < 20 || text.length > 6000) return null;
  for (const rule of FORBIDDEN) {
    if (rule.re.test(text)) return null;
  }
  if (!/\bvoid\s+main\s*\(/.test(text)) return null;
  if (!/\bgl_FragColor\b/.test(text)) return null;
  // Balanced braces keep the compile error surface small and predictable.
  let depth = 0;
  for (const ch of text) {
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) return null;
    }
  }
  if (depth !== 0) return null;
  return text;
}
