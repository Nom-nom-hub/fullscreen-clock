import { memo, useEffect, useRef, useState } from 'react';
import type { ShaderBackground as ShaderCfg } from '../schema/types';
import { getShaderBody } from './shaderRegistry';
import { sanitizeShaderGlsl, wrapFragmentShader } from '../services/shaderCode';
import { parseColor } from './palette';

interface Props {
  shader: ShaderCfg;
  playing?: boolean;
  quality?: 'full' | 'balanced' | 'low';
}

const VERTEX_SRC = 'attribute vec2 a_pos;\nvoid main() {\n  gl_Position = vec4(a_pos, 0.0, 1.0);\n}\n';

/** Fragment body for the configuration: builtin preset, installed plugin shader or inline custom GLSL. */
export function resolveShaderBody(shader: ShaderCfg): string | null {
  if (!shader) return null;
  if (shader.preset === 'custom') {
    if (shader.pluginShaderId) {
      const body = getShaderBody(shader.pluginShaderId);
      if (body) return body;
    }
    if (shader.glsl) return sanitizeShaderGlsl(shader.glsl);
    return null;
  }
  return getShaderBody(shader.preset);
}

function colorVec(hex: string, fallback: [number, number, number]): [number, number, number] {
  const c = parseColor(hex);
  if (!c) return fallback;
  return [c.r / 255, c.g / 255, c.b / 255];
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('Shader compile failed', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/** WebGL shader background. Falls back to a CSS gradient when WebGL or the shader is not available. */
export const ShaderBackground = memo(function ShaderBackground({ shader, playing = true, quality = 'full' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);
  const shaderKey = `${shader.preset}|${shader.pluginShaderId ?? ''}|${shader.glsl ?? ''}`;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const body = resolveShaderBody(shader);
    if (!body) {
      setFailed(true);
      return;
    }
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) {
      setFailed(true);
      return;
    }
    setFailed(false);
    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = compile(gl, gl.FRAGMENT_SHADER, wrapFragmentShader(body));
    if (!vs || !fs) {
      setFailed(true);
      return;
    }
    const program = gl.createProgram();
    if (!program) {
      setFailed(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('Shader link failed', gl.getProgramInfoLog(program));
      setFailed(true);
      return;
    }
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uC1 = gl.getUniformLocation(program, 'u_c1');
    const uC2 = gl.getUniformLocation(program, 'u_c2');
    const uC3 = gl.getUniformLocation(program, 'u_c3');
    const uInt = gl.getUniformLocation(program, 'u_intensity');
    const glRef = gl;
    const progRef = program;
    const c1 = colorVec(shader.color1, [0.16, 0.1, 0.42]);
    const c2 = colorVec(shader.color2, [0.05, 0.37, 0.44]);
    const c3 = colorVec(shader.color3, [0.72, 0.2, 0.5]);
    const resScale = quality === 'low' ? 0.5 : quality === 'balanced' ? 0.75 : 1;

    let raf = 0;
    let start = performance.now();
    let lastKey = '';
    let stopped = false;

    const render = (now: number) => {
      if (stopped) return;
      const parent = canvas.parentElement;
      const cssW = Math.max(1, parent?.clientWidth || canvas.clientWidth || 640);
      const cssH = Math.max(1, parent?.clientHeight || canvas.clientHeight || 360);
      const w = Math.max(16, Math.round(cssW * resScale));
      const h = Math.max(16, Math.round(cssH * resScale));
      const sizeKey = `${w}x${h}`;
      if (sizeKey !== lastKey) {
        lastKey = sizeKey;
        canvas.width = w;
        canvas.height = h;
        glRef.viewport(0, 0, w, h);
      }
      const t = (((now - start) / 1000) * (Number.isFinite(shader.speed) ? shader.speed : 1)) % 3600;
      glRef.uniform2f(uRes, w, h);
      glRef.uniform1f(uTime, t);
      glRef.uniform3f(uC1, c1[0], c1[1], c1[2]);
      glRef.uniform3f(uC2, c2[0], c2[1], c2[2]);
      glRef.uniform3f(uC3, c3[0], c3[1], c3[2]);
      glRef.uniform1f(uInt, Number.isFinite(shader.intensity) ? shader.intensity : 1);
      glRef.drawArrays(glRef.TRIANGLES, 0, 3);
      if (playing) {
        raf = requestAnimationFrame(render);
      } else {
        // Paused: keep polling slowly so the size can change, but do not advance time.
        raf = window.setTimeout(() => render(now), 400) as unknown as number;
      }
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      stopped = true;
    };
    canvas.addEventListener('webglcontextlost', onLost);
    raf = requestAnimationFrame(render);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(raf);
      canvas.removeEventListener('webglcontextlost', onLost);
      try {
        glRef.deleteProgram(progRef);
        glRef.deleteShader(vs);
        glRef.deleteShader(fs);
        glRef.deleteBuffer(buf);
      } catch {
        /* context already gone */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shaderKey, shader.speed, shader.intensity, shader.color1, shader.color2, shader.color3, playing, quality]);

  const fallback = (
    <div
      className="fsc-shader-fallback"
      style={{
        position: 'absolute',
        inset: 0,
        background: `radial-gradient(120% 90% at 30% 20%, ${shader.color1}, transparent 60%), radial-gradient(100% 100% at 80% 80%, ${shader.color3}, transparent 60%), ${shader.color2}`,
      }}
    />
  );

  return (
    <>
      <canvas
        ref={canvasRef}
        className="fsc-shader-canvas"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: failed ? 'none' : 'block' }}
        aria-hidden="true"
      />
      {failed ? fallback : null}
    </>
  );
});
