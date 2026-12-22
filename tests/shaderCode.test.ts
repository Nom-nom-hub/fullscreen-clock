import { describe, expect, it } from 'vitest';
import { SHADER_HEADER, sanitizeShaderGlsl, wrapFragmentShader } from '../src/services/shaderCode';

const VALID = `void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec3 col = mix(u_c1, u_c2, uv.x + 0.5 * sin(u_time + uv.y * 6.0));
  gl_FragColor = vec4(col, 1.0);
}`;

describe('shaderCode', () => {
  it('wraps a body with the uniform header', () => {
    const full = wrapFragmentShader(VALID);
    expect(full.startsWith(SHADER_HEADER)).toBe(true);
    expect(full).toContain('uniform vec2 u_resolution;');
    expect(full).toContain('uniform float u_time;');
    expect(full).toContain('uniform vec3 u_c1;');
    expect(full).toContain('void main()');
    expect(full.indexOf(SHADER_HEADER)).toBe(0);
  });

  it('accepts a safe fragment body', () => {
    expect(sanitizeShaderGlsl(VALID)).toBe(VALID);
    expect(sanitizeShaderGlsl('  void main(){ gl_FragColor = vec4(u_c1, 1.0); }  ')).toBe('void main(){ gl_FragColor = vec4(u_c1, 1.0); }');
  });

  it('rejects non-strings and empty or huge input', () => {
    expect(sanitizeShaderGlsl(null)).toBeNull();
    expect(sanitizeShaderGlsl(42)).toBeNull();
    expect(sanitizeShaderGlsl('void main(){gl_FragColor=vec4(1.0);}')).not.toBeNull();
    expect(sanitizeShaderGlsl('void main(){}')).toBeNull();
    expect(sanitizeShaderGlsl('void main(){ gl_FragColor = vec4(1.0); }\n' + '// pad\n'.repeat(1100))).toBeNull();
    expect(sanitizeShaderGlsl('   ')).toBeNull();
    expect(sanitizeShaderGlsl('')).toBeNull();
  });

  it('requires void main and gl_FragColor', () => {
    expect(sanitizeShaderGlsl('float f(float x) { return x * 2.0; }')).toBeNull();
    expect(sanitizeShaderGlsl('void main() { float x = 1.0; }')).toBeNull();
  });

  it('rejects preprocessor lines, loops, samplers, textures and declarations', () => {
    const bad = [
      '#version 300 es\nvoid main(){ gl_FragColor = vec4(1.0); }',
      'void main(){ for (int i = 0; i < 10; i++) { } gl_FragColor = vec4(1.0); }',
      'void main(){ while (true) { } gl_FragColor = vec4(1.0); }',
      'uniform sampler2D tex; void main(){ gl_FragColor = vec4(1.0); }',
      'void main(){ gl_FragColor = texture2D(tex, vec2(0.0)); }',
      'void main(){ discard; gl_FragColor = vec4(1.0); }',
      'varying vec2 vUv; void main(){ gl_FragColor = vec4(1.0); }',
      'layout(location = 0) out vec4 c; void main(){ gl_FragColor = vec4(1.0); }',
    ];
    for (const src of bad) expect(sanitizeShaderGlsl(src), src.slice(0, 30)).toBeNull();
  });

  it('rejects unbalanced braces', () => {
    expect(sanitizeShaderGlsl('void main(){ gl_FragColor = vec4(1.0); ')).toBeNull();
    expect(sanitizeShaderGlsl('void main(){ if (true) { } gl_FragColor = vec4(1.0); }}')).toBeNull();
  });

  it('keeps comments and comparisons', () => {
    const src = `// simple gradient
void main() {
  float x = step(0.5, gl_FragCoord.x / u_resolution.x);
  gl_FragColor = vec4(x, x < 0.5 ? 0.0 : 1.0, 0.0, 1.0);
}`;
    expect(sanitizeShaderGlsl(src)).toBe(src);
  });
});
