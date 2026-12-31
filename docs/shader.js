(function () {
  "use strict";

  var VERT = [
    "attribute vec2 a_pos;",
    "void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }"
  ].join("\n");

  var FRAG = [
    "precision highp float;",
    "uniform vec2 u_res;",
    "uniform float u_time;",
    "uniform float u_dark;",
    "uniform float u_brand;",
    "uniform vec2 u_mouse;",
    "uniform float u_leftFade;",
    "",
    "float hash(vec2 p) {",
    "  p = fract(p * vec2(123.34, 456.21));",
    "  p += dot(p, p + 45.32);",
    "  return fract(p.x * p.y);",
    "}",
    "",
    "float field(vec2 p, float t) {",
    "  vec2 r = vec2(p.x * 0.89 + p.y * 0.45, -p.x * 0.45 + p.y * 0.89);",
    "  float w1 = sin(r.y * 1.9 + r.x * 0.8 + t * 0.50);",
    "  float w2 = cos(r.x * 1.5 - r.y * 1.1 - t * 0.38);",
    "  vec2 q = r + vec2(w1, w2) * 0.45;",
    "  float a = q.y * 2.8 + q.x * 0.6 + t * 0.32;",
    "  float b = q.y * 4.9 - q.x * 0.9 - t * 0.24 + 0.7 * sin(q.x * 1.4 + t * 0.27);",
    "  float c = q.y * 7.6 + q.x * 1.5 + t * 0.19;",
    "  return sin(a) * 0.66 + sin(b) * 0.25 + sin(c) * 0.09;",
    "}",
    "",
    "void main() {",
    "  vec2 uv = gl_FragCoord.xy / u_res;",
    "  float aspect = u_res.x / max(u_res.y, 1.0);",
    "  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 1.7;",
    "  float t = u_time * 0.55;",
    "",
    "  float eps = 0.01;",
    "  float h0 = field(p, t);",
    "  float hx = field(p + vec2(eps, 0.0), t);",
    "  float hy = field(p + vec2(0.0, eps), t);",
    "  float bump = 0.34;",
    "  vec3 N = normalize(vec3(-(hx - h0) / eps * bump, -(hy - h0) / eps * bump, 1.0));",
    "",
    "  vec3 L1 = normalize(vec3(-0.32 + sin(t * 0.23) * 0.22 + (u_mouse.x - 0.5) * 0.5, 0.52 + cos(t * 0.19) * 0.18 + (0.5 - u_mouse.y) * 0.35, 0.92));",
    "  vec3 L2 = normalize(vec3(0.68, -0.46, 0.62));",
    "  vec3 H1 = normalize(L1 + vec3(0.0, 0.0, 1.0));",
    "",
    "  float diff = clamp(dot(N, L1) * 0.5 + 0.5, 0.0, 1.0);",
    "  float fill = clamp(dot(N, L2) * 0.5 + 0.5, 0.0, 1.0);",
    "  float s = diff * 0.74 + fill * 0.26;",
    "  float ndh = max(dot(N, H1), 0.0);",
    "  float specBroad = pow(ndh, 9.0);",
    "  float specSoft = pow(ndh, 26.0);",
    "",
    "  // Light: warm pearl satin with a breath of sage and champagne",
    "  vec3 lShadow = vec3(0.895, 0.891, 0.878);",
    "  vec3 lMid = vec3(0.953, 0.953, 0.941);",
    "  vec3 lHigh = vec3(0.992, 0.992, 0.988);",
    "  vec3 colL = mix(lShadow, lMid, smoothstep(0.18, 0.56, s));",
    "  colL = mix(colL, lHigh, smoothstep(0.55, 0.92, s));",
    "  colL += specBroad * 0.03 + specSoft * 0.03;",
    "  float sageBand = smoothstep(-0.5, 0.9, sin(p.x * 0.55 - p.y * 0.45 + t * 0.17)) * smoothstep(0.42, 0.85, s);",
    "  colL = mix(colL, vec3(0.868, 0.926, 0.890), sageBand * 0.44);",
    "  float warmBand = (1.0 - smoothstep(-0.8, 0.2, sin(p.x * 0.48 + t * 0.13))) * (1.0 - smoothstep(0.3, 0.6, s));",
    "  colL = mix(colL, vec3(0.948, 0.932, 0.900), warmBand * 0.55);",
    "",
    "  // Dark: moonlit graphite silk with faint emerald undertone",
    "  vec3 dBase = vec3(0.0706, 0.0745, 0.0784);",
    "  vec3 dMid = vec3(0.126, 0.134, 0.143);",
    "  vec3 dHigh = vec3(0.21, 0.222, 0.234);",
    "  vec3 colD = mix(dBase, dMid, smoothstep(0.18, 0.60, s));",
    "  colD = mix(colD, dHigh, smoothstep(0.60, 0.95, s));",
    "  colD += (specBroad * 0.036 + specSoft * 0.062) * vec3(0.95, 1.0, 0.98);",
    "  float emeraldBand = smoothstep(0.0, 1.0, sin(p.x * 0.55 + p.y * 0.75 - t * 0.18)) * smoothstep(0.35, 0.82, s);",
    "  colD = mix(colD, vec3(0.10, 0.215, 0.16), emeraldBand * 0.34);",
    "",
    "  // Brand CTA: slightly richer sheen with a gentle center calm zone for type",
    "  float calmZone = 1.0 - smoothstep(0.12, 0.62, length((uv - vec2(0.46, 0.5)) * vec2(1.2, 1.0)));",
    "  vec3 colB = mix(dBase * 1.05, dMid * 1.18, smoothstep(0.14, 0.58, s));",
    "  colB = mix(colB, dHigh * 1.18, smoothstep(0.56, 0.94, s) * (1.0 - calmZone * 0.55));",
    "  colB += (specBroad * 0.045 + specSoft * 0.075) * (1.0 - calmZone * 0.45) * vec3(0.96, 1.0, 0.97);",
    "  float bEmerald = smoothstep(-0.2, 0.9, sin(p.x * 0.7 - p.y * 0.6 + t * 0.21)) * smoothstep(0.3, 0.85, s);",
    "  colB = mix(colB, vec3(0.09, 0.23, 0.16), bEmerald * 0.38 * (1.0 - calmZone * 0.5));",
    "",
    "  vec3 surf = mix(colL, colD, u_dark);",
    "  vec3 col = mix(surf, colB, u_brand);",
    "",
    "  vec3 pageBg = mix(vec3(0.9529, 0.9529, 0.9412), vec3(0.0706, 0.0745, 0.0784), u_dark);",
    "  pageBg = mix(pageBg, vec3(0.0784, 0.0824, 0.0902), u_brand);",
    "",
    "  float ex = smoothstep(0.0, 0.12, uv.x) * (1.0 - smoothstep(0.88, 1.0, uv.x));",
    "  float ey = smoothstep(0.0, 0.14, uv.y) * (1.0 - smoothstep(0.86, 1.0, uv.y));",
    "  float edge = mix(ex * ey, 1.0, u_brand * 0.65);",
    "  float calm = mix(1.0, mix(0.45, 1.0, smoothstep(0.04, 0.50, uv.x)), u_leftFade);",
    "  col = mix(pageBg, col, clamp(edge * calm, 0.0, 1.0));",
    "",
    "  col += (hash(floor(gl_FragCoord.xy)) - 0.5) * (1.6 / 255.0);",
    "  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);",
    "}"
  ].join("\n");

  function getIsDark() {
    var attr = document.documentElement.getAttribute("data-theme");
    if (attr === "dark") return true;
    if (attr === "light") return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function mount(canvas) {
    var mode = canvas.getAttribute("data-dial-shader") || "surface";
    var isBrand = mode === "brand" ? 1 : 0;
    var leftFade = parseFloat(canvas.getAttribute("data-left-fade") || "0");

    var gl;
    try {
      gl = canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power"
      });
    } catch (_) {
      return;
    }
    if (!gl) return;

    var hasDeriv = Boolean(gl.getExtension("OES_standard_derivatives"));
    var fragSrc = (hasDeriv ? "#extension GL_OES_standard_derivatives : enable\n" : "") + FRAG;

    function compile(type, src) {
      var s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    }

    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return;

    var prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var aPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    var uRes = gl.getUniformLocation(prog, "u_res");
    var uTime = gl.getUniformLocation(prog, "u_time");
    var uDark = gl.getUniformLocation(prog, "u_dark");
    var uBrand = gl.getUniformLocation(prog, "u_brand");
    var uMouse = gl.getUniformLocation(prog, "u_mouse");
    var uLeftFade = gl.getUniformLocation(prog, "u_leftFade");

    canvas.style.opacity = "1";

    var raf = 0;
    var inView = true;
    var width = 0;
    var height = 0;
    var darkVal = isBrand ? 1 : (getIsDark() ? 1 : 0);
    var darkTarget = darkVal;
    var mx = 0.5, my = 0.5, tmx = 0.5, tmy = 0.5;
    var reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    var darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
    var start = performance.now();

    function updateDarkTarget() {
      darkTarget = isBrand ? 1 : (getIsDark() ? 1 : 0);
      ensureLoop();
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      var scale = Math.min(window.devicePixelRatio || 1, 2) * 0.85;
      var w = Math.max(1, Math.min(1920, Math.round(rect.width * scale)));
      var h = Math.max(1, Math.min(1920, Math.round(rect.height * scale)));
      if (w !== width || h !== height) {
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    function draw(now) {
      raf = 0;
      resize();
      var reduced = reducedQuery.matches;
      var elapsed = reduced ? 8 : (now - start) / 1000 + 8;

      darkVal += (darkTarget - darkVal) * (reduced ? 1 : 0.14);
      if (Math.abs(darkTarget - darkVal) < 0.002) darkVal = darkTarget;
      mx += (tmx - mx) * 0.05;
      my += (tmy - my) * 0.05;

      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uDark, darkVal);
      gl.uniform1f(uBrand, isBrand);
      gl.uniform2f(uMouse, mx, my);
      gl.uniform1f(uLeftFade, leftFade);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      var stillActive =
        !reduced ||
        Math.abs(darkTarget - darkVal) > 0.002 ||
        Math.abs(tmx - mx) > 0.001 ||
        Math.abs(tmy - my) > 0.001;

      if (stillActive && inView && !document.hidden) {
        raf = requestAnimationFrame(draw);
      }
    }

    function ensureLoop() {
      if (!raf && inView && !document.hidden) {
        raf = requestAnimationFrame(draw);
      }
    }

    function onPointerMove(e) {
      if (isBrand || reducedQuery.matches) return;
      tmx = e.clientX / Math.max(window.innerWidth, 1);
      tmy = e.clientY / Math.max(window.innerHeight, 1);
      ensureLoop();
    }

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) ensureLoop();
    });
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    var themeObserver = new MutationObserver(updateDarkTarget);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    darkMedia.addEventListener("change", updateDarkTarget);
    reducedQuery.addEventListener("change", ensureLoop);

    if ("ResizeObserver" in window) {
      new ResizeObserver(function () {
        ensureLoop();
      }).observe(canvas);
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        function (entries) {
          inView = entries[0] ? entries[0].isIntersecting : true;
          if (inView) ensureLoop();
        },
        { rootMargin: "80px" }
      ).observe(canvas);
    }

    resize();
    ensureLoop();
  }

  function init() {
    document.querySelectorAll("canvas[data-dial-shader]").forEach(mount);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
