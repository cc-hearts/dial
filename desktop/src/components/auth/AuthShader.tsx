import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_BODY = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform float u_dark;
uniform float u_brand;
uniform vec2 u_mouse;

const float TAU = 6.28318530718;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hairline(float phase, float duty, float wHint) {
  float d = abs(fract(phase - 0.5) - 0.5);
  float w = wHint;
  #ifdef GL_OES_standard_derivatives
    w = fwidth(phase);
  #endif
  float halfW = duty * 0.5;
  float fw = max(w, 0.02);
  float line = 1.0 - smoothstep(max(halfW - fw * 0.6, 0.0), halfW + fw * 0.6, d);
  float nyq = 1.0 - smoothstep(0.18, 0.34, w);
  return line * nyq;
}

float ringLine(float r, float target, float halfPx, float h) {
  float d = abs(r - target) * h;
  return 1.0 - smoothstep(halfPx - 0.35, halfPx + 0.45, d);
}

float ringTicks(float r, float a, float count, float inner, float outer, float halfPx, float h) {
  float sector = abs(fract(a / TAU * count + 0.5) - 0.5);
  float distPx = sector * (TAU / count) * r * h;
  float line = 1.0 - smoothstep(halfPx - 0.35, halfPx + 0.45, distPx);
  float band = smoothstep(inner - 0.0012, inner + 0.0012, r)
             * (1.0 - smoothstep(outer - 0.0012, outer + 0.0012, r));
  return line * band;
}

// x = lathe + guilloche lines, y = bezel circles & minute track, z = luster
vec3 engraving(vec2 uv, float aspect, float t, bool isBrand) {
  float h = u_res.y;
  vec2 mp = (u_mouse - 0.5) * 0.018;
  vec2 c = isBrand ? vec2(1.12, 0.64) : vec2(1.02, 0.48);
  float R = isBrand ? 0.58 : 0.68;
  vec2 p = (uv - c + mp) * vec2(aspect, 1.0);
  float r = length(p) + 1e-5;
  float a = atan(p.y, p.x);
  float u = r / R;

  // 1. Inner medallion: fine concentric lathe-turned rings
  float centerZone = 1.0 - smoothstep(0.268, 0.282, u);
  float turned = hairline(r * (h / 8.0), 0.3, 1.0 / 8.0) * centerZone;

  // 2. Guilloche band: hypotrochoid Fourier series (fundamental 32 + octave 64),
  //    congruent parallel rosette rings with strictly positive radial derivative.
  float freq = h / 10.5;
  float rot = t * 0.045;
  float phase = r * freq
              + 0.27 * sin(a * 32.0 + r * 14.0 + rot)
              + 0.06 * sin(a * 64.0 + r * 28.0 + rot * 2.0 + 1.5708);
  float guillocheZone = smoothstep(0.288, 0.305, u) * (1.0 - smoothstep(0.558, 0.578, u));
  float guilloche = hairline(phase, 0.26, freq / h) * guillocheZone;

  float weave = clamp(max(guilloche, turned * 0.8), 0.0, 1.0);

  // 3. Crisp bezel circles, 60 minute ticks and 12 hour batons
  float det = ringLine(r, 0.285 * R, 0.6, h);
  det = max(det, ringLine(r, 0.58 * R, 0.8, h));
  det = max(det, ringLine(r, 0.70 * R, 0.8, h));
  det = max(det, ringTicks(r, a, 60.0, 0.615 * R, 0.68 * R, 0.65, h) * 0.85);
  det = max(det, ringTicks(r, a, 12.0, 0.59 * R, 0.68 * R, 1.25, h));

  float la = t * 0.09 + 0.8;
  vec2 lightDir = vec2(cos(la), sin(la));
  vec2 tangent = vec2(-sin(a), cos(a));
  float luster = 0.82 + 0.18 * dot(tangent, lightDir);

  return vec3(weave, det, luster);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  float aspect = u_res.x / max(u_res.y, 1.0);

  float grain = hash(floor(gl_FragCoord.xy)) - 0.5;

  // Brand: matte deep indigo-slate with silver intaglio dial
  vec3 bEng = engraving(uv, aspect, u_time, true);
  float bGuard = mix(0.6, 1.0, smoothstep(0.3, 0.75, uv.x));
  float bShade = smoothstep(0.0, 1.35, length((uv - vec2(0.15, 0.88)) * vec2(aspect * 0.7, 1.0)));
  vec3 bBase = mix(vec3(0.150, 0.158, 0.218), vec3(0.096, 0.101, 0.146), bShade);
  float bLineAlpha = (bEng.x * bEng.z * 0.13 + bEng.y * 0.30) * bGuard;
  vec3 bCol = mix(bBase, vec3(0.80, 0.83, 0.98), clamp(bLineAlpha, 0.0, 0.36));

  // Light surface: warm matte paper, graphite dial on the right
  vec3 lEng = engraving(uv, aspect, u_time, false);
  float lShade = smoothstep(0.1, 1.3, length((uv - vec2(0.15, 0.85)) * vec2(aspect * 0.7, 1.0)));
  vec3 lPaper = mix(vec3(0.962, 0.959, 0.951), vec3(0.932, 0.929, 0.916), lShade);
  float lInk = lEng.x * lEng.z * 0.15 + lEng.y * 0.42;
  vec3 lCol = mix(lPaper, vec3(0.24, 0.25, 0.30), clamp(lInk, 0.0, 0.44));

  // Dark surface: matte charcoal, pale titanium dial on the right
  vec3 dEng = engraving(uv, aspect, u_time, false);
  vec3 dBase = mix(vec3(0.130, 0.132, 0.144), vec3(0.096, 0.098, 0.108), lShade);
  float dInk = dEng.x * dEng.z * 0.11 + dEng.y * 0.26;
  vec3 dCol = mix(dBase, vec3(0.80, 0.83, 0.93), clamp(dInk, 0.0, 0.28));

  vec3 surfaceCol = mix(lCol, dCol, u_dark);
  vec3 col = mix(surfaceCol, bCol, u_brand);
  col += grain * (2.2 / 255.0);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

interface AuthShaderProps {
  darkMode: boolean;
  variant: "brand" | "surface";
  className?: string;
}

export function AuthShader({ darkMode, variant, className }: AuthShaderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const darkTargetRef = useRef(darkMode ? 1 : 0);
  const kickRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    darkTargetRef.current = darkMode ? 1 : 0;
    kickRef.current?.();
  }, [darkMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const hasDeriv = Boolean(gl.getExtension("OES_standard_derivatives"));
    const fragSrc =
      (hasDeriv ? "#extension GL_OES_standard_derivatives : enable\n" : "") +
      FRAG_BODY;

    function compile(type: number, src: string) {
      const s = gl!.createShader(type);
      if (!s) return null;
      gl!.shaderSource(s, src);
      gl!.compileShader(s);
      if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) {
        gl!.deleteShader(s);
        return null;
      }
      return s;
    }

    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uDark = gl.getUniformLocation(prog, "u_dark");
    const uBrand = gl.getUniformLocation(prog, "u_brand");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    gl.uniform1f(uBrand, variant === "brand" ? 1 : 0);

    let raf = 0;
    let disposed = false;
    let width = 0;
    let height = 0;
    let darkVal = darkTargetRef.current;
    let mx = 0.5;
    let my = 0.5;
    let targetMx = 0.5;
    let targetMy = 0.5;
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    function resize() {
      if (!canvas || !gl) return;
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.85;
      const w = Math.max(1, Math.min(1600, Math.round(rect.width * scale)));
      const h = Math.max(1, Math.min(1600, Math.round(rect.height * scale)));
      if (w !== width || h !== height) {
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    function onPointerMove(e: PointerEvent) {
      targetMx = e.clientX / Math.max(window.innerWidth, 1);
      targetMy = 1 - e.clientY / Math.max(window.innerHeight, 1);
    }

    const start = performance.now();
    function draw(now: number) {
      raf = 0;
      if (disposed || !gl) return;
      resize();
      const reduced = reducedQuery.matches;
      const elapsed = reduced ? 30 : (now - start) / 1000 + 30;
      darkVal += (darkTargetRef.current - darkVal) * (reduced ? 0.25 : 0.12);
      mx += (targetMx - mx) * 0.05;
      my += (targetMy - my) * 0.05;

      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uDark, darkVal);
      gl.uniform2f(uMouse, mx, my);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const themeMoving = Math.abs(darkTargetRef.current - darkVal) > 0.004;
      const pointerMoving =
        Math.abs(targetMx - mx) > 0.001 || Math.abs(targetMy - my) > 0.001;
      if (
        !document.hidden &&
        (!reduced || themeMoving || pointerMoving)
      ) {
        raf = requestAnimationFrame(draw);
      }
    }

    function ensureLoop() {
      if (!disposed && !raf && !document.hidden) {
        raf = requestAnimationFrame(draw);
      }
    }

    function onVisibility() {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else {
        ensureLoop();
      }
    }

    const ro = new ResizeObserver(() => {
      resize();
      ensureLoop();
    });
    ro.observe(canvas);
    resize();

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    reducedQuery.addEventListener("change", ensureLoop);
    kickRef.current = ensureLoop;

    draw(performance.now());

    return () => {
      disposed = true;
      kickRef.current = null;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      reducedQuery.removeEventListener("change", ensureLoop);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn("pointer-events-none block size-full", className)}
    />
  );
}
