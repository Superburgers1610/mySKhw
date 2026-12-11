/*
 * Gradient Waves, from React Bits (https://reactbits.dev), registry item GradientWaves-TS-TW.
 * Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0; the full notice is in
 * ./LICENSE.md and must stay with this file.
 *
 * Used for the front-page hero background only. Loaded after first paint, so ogl never reaches an
 * app route or the LCP. Pauses off-screen and in hidden tabs.
 */

import { Mesh, Program, Renderer, Triangle } from 'ogl';
import { tokenRgb } from './tokenRgb';

const vertex = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragment = `#version 300 es
precision highp float;
uniform vec2 iResolution;
uniform float iTime;
uniform float uSpeed;
uniform float uAmplitude;
uniform float uWaveScale;
uniform float uWaveRatio;
uniform float uSwell;
uniform float uTurbulence;
uniform float uTilt;
uniform float uZoom;
uniform float uHeight;
uniform float uFogDepth;
uniform float uSteps;
uniform vec3 uHorizonColor;
uniform vec3 uWaveColor;
uniform vec3 uCrestColor;
out vec4 fragColor;

const float MAX_DIST = 20000.0;

float plasma(vec3 r, vec2 freq, vec4 tc) {
  float mx = r.x + tc.x;
  mx += uSwell * sin((r.y + mx) / 20.0 + tc.y);
  float my = r.y - tc.z;
  my += uTurbulence * cos(r.x / 23.0 + tc.w);
  return r.z - (sin(mx * freq.x) * uAmplitude + sin(my * freq.y) * uAmplitude + uHeight);
}

float raymarch(vec3 pos, vec3 dir, vec2 freq, vec4 tc) {
  float dist = 0.0;
  for (int i = 0; i < 128; i++) {
    if (float(i) >= uSteps) break;
    float dscene = plasma(pos + dist * dir, freq, tc);
    if (abs(dscene) < 0.1) break;
    dist += 0.9 * dscene;
    if (!(abs(dist) < MAX_DIST)) return MAX_DIST;
  }
  return dist;
}

void main() {
  float T = iTime * uSpeed;
  vec2 freq = vec2(uWaveScale / 7.0, (uWaveScale * uWaveRatio) / 3.0);
  vec4 tc = vec4(T / 0.130, T / 0.810, T / 0.200, T / 0.710);
  float c, s;
  float vfov = (3.14159 / 2.3) / max(uZoom, 0.05);
  vec3 cam = vec3(0.0, 0.0, 30.0);
  vec2 uv = (gl_FragCoord.xy / iResolution.xy) - 0.5;
  uv.x *= iResolution.x / iResolution.y;
  uv.y *= -1.0;

  vec3 dir = vec3(0.0, 0.0, -1.0);
  float ulen = length(uv);
  float xrot = vfov * ulen;
  c = cos(xrot); s = sin(xrot);
  dir = mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c) * dir;
  vec2 nuv = ulen > 1e-5 ? uv / ulen : vec2(1.0, 0.0);
  c = nuv.x; s = nuv.y;
  dir = mat3(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0) * dir;
  c = cos(uTilt); s = sin(uTilt);
  dir = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c) * dir;

  float dist = raymarch(cam, dir, freq, tc);
  vec3 pos = cam + dist * dir;

  float t = clamp(uFogDepth / max(dist, 0.001), 0.0, 1.0);
  vec3 body = mix(uWaveColor, uCrestColor, clamp(pos.z * 0.11 + 0.5, 0.0, 1.0));
  vec3 col = clamp(mix(uHorizonColor, body, t), 0.0, 1.0);
  fragColor = vec4(col * t, t);
}
`;

/**
 * Starts the waves in `container` (it gets a full-size canvas). Returns a stop function that frees
 * the WebGL context, or null when WebGL 2 isn't available.
 */
export function startGradientWaves(container: HTMLElement): (() => void) | null {
  let renderer: Renderer;
  try {
    renderer = new Renderer({
      webgl: 2,
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      // Half resolution, stretched by the browser: the waves are soft fog, so it looks the same,
      // and the ray march costs a quarter (sign-in fills the screen with them, and school laptops
      // have weak integrated GPUs).
      dpr: 0.5,
    });
  } catch {
    return null;
  }
  const gl = renderer.gl;
  if (!gl) return null;
  gl.clearColor(0, 0, 0, 0);
  const canvas = gl.canvas as HTMLCanvasElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);

  const horizon = tokenRgb('--band-mid', container);
  const crest = tokenRgb('--band-focus', container);
  const program = new Program(gl, {
    vertex,
    fragment,
    uniforms: {
      iTime: { value: 0 },
      iResolution: { value: new Float32Array([1, 1]) },
      uSpeed: { value: 0.4 },
      uAmplitude: { value: 4.4 },
      uWaveScale: { value: 0.6 },
      uWaveRatio: { value: 0.9 },
      uSwell: { value: 28 },
      uTurbulence: { value: 20 },
      uTilt: { value: 1.11 },
      uZoom: { value: 1 },
      uHeight: { value: 5.5 },
      uFogDepth: { value: 15 },
      uSteps: { value: 40 },
      uHorizonColor: { value: new Float32Array(horizon) },
      uWaveColor: { value: new Float32Array(horizon.map((h, i) => h + (crest[i]! - h) * 0.35)) },
      uCrestColor: { value: new Float32Array(crest) },
    },
  });
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

  const setSize = () => {
    const rect = container.getBoundingClientRect();
    renderer.setSize(Math.max(1, Math.floor(rect.width)), Math.max(1, Math.floor(rect.height)));
    const res = program.uniforms.iResolution!.value as Float32Array;
    res[0] = gl.drawingBufferWidth;
    res[1] = gl.drawingBufferHeight;
    renderer.render({ scene: mesh });
  };
  const ro = new ResizeObserver(setSize);
  ro.observe(container);
  setSize();

  let raf = 0;
  let visible = true;
  let pageVisible = !document.hidden;
  const t0 = performance.now();
  const loop = (t: number) => {
    program.uniforms.iTime!.value = (t - t0) * 0.001;
    renderer.render({ scene: mesh });
    raf = requestAnimationFrame(loop);
  };
  const tryStart = () => {
    if (visible && pageVisible && raf === 0) raf = requestAnimationFrame(loop);
  };
  const tryStop = () => {
    if (raf !== 0) cancelAnimationFrame(raf);
    raf = 0;
  };
  const io = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    if (visible) tryStart();
    else tryStop();
  });
  io.observe(container);
  const onVisibility = () => {
    pageVisible = !document.hidden;
    if (pageVisible) tryStart();
    else tryStop();
  };
  document.addEventListener('visibilitychange', onVisibility);
  tryStart();

  return () => {
    tryStop();
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.remove();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
