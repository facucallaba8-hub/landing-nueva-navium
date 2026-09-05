(() => {
  const canvas = document.querySelector("[data-hero-ocean]");
  const button = document.querySelector("[data-hero-motion-toggle]");
  if (!canvas || !button) return;

  const hero = canvas.closest(".hero");
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return; // The same photograph remains underneath on unsupported devices.

  const vertexSource = `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;
  const fragmentSource = `
    precision highp float;
    uniform sampler2D photo;
    uniform vec2 crop;
    uniform vec2 focus;
    uniform float time;
    varying vec2 uv;

    float waterline(float x) {
      // Follow the contact line in this photo: open water beside the stern and bow,
      // and the lower edge of the hull between them. The vessel stays rigid.
      float hull = smoothstep(0.145, 0.205, x) * (1.0 - smoothstep(0.800, 0.855, x));
      return mix(0.608, 0.633, hull);
    }

    vec3 waterSample(vec2 p, float phase, float depth, float sea) {
      vec2 flow = p;
      // A stronger current starts at the hull, not only in the foreground.
      flow.x += (phase - 0.5) * (0.034 + depth * 0.060) * sea;
      flow.x += sin(p.y * 230.0 + p.x * 31.0 - time * 3.1) * 0.0026 * sea;
      flow.y += (sin(p.x * 110.0 + p.y * 68.0 - time * 3.6)
              + sin(p.x * 51.0 - p.y * 155.0 + time * 2.1) * 0.45)
              * (0.0018 + depth * 0.0034) * sea;
      // Do not pull red/black hull pixels into the displaced water at either end.
      flow.y = mix(flow.y, max(flow.y, waterline(flow.x) + 0.002), sea);
      return texture2D(photo, clamp(flow, 0.001, 0.999)).rgb;
    }

    void main() {
      // These coordinates are tied to the original photograph, before responsive cropping.
      vec2 p = uv * crop + (vec2(1.0) - crop) * focus;
      p = (p - 0.5) / 1.025 + 0.5;
      // A following camera gives the hull a gentle drift without bending its silhouette.
      p.x += sin(time * 0.15) * 0.004;
      p.y += sin(time * 0.7) * 0.00065;
      float line = waterline(p.x);
      float sea = smoothstep(line + 0.001, line + 0.006, p.y);
      float depth = smoothstep(0.62, 1.0, p.y);
      float phase = fract(time * 0.24);
      float otherPhase = fract(phase + 0.5);
      // Two offset flows crossfade at their resets: no backwards travel or visible loop seam.
      float weight = 0.5 - 0.5 * cos(phase * 6.28318530718);
      vec3 color = mix(waterSample(p, otherPhase, depth, sea), waterSample(p, phase, depth, sea), weight);

      // Moving crests pick out the photographed wake next to the hull and spread
      // behind the stern. Irregular modulation avoids a solid, pulsing white stripe.
      float hullSpan = smoothstep(0.055, 0.16, p.x) * (1.0 - smoothstep(0.84, 0.91, p.x));
      float distanceToHull = max(0.0, p.y - line);
      float wake = exp(-distanceToHull * 65.0) * sea * hullSpan;
      float ripple = sin(p.x * 175.0 + p.y * 190.0 + time * 8.5
                       + sin(p.x * 47.0 - p.y * 93.0 + time * 2.3) * 1.6);
      float crest = pow(0.5 + 0.5 * ripple, 4.0);
      float textureLight = smoothstep(0.32, 0.76, dot(color, vec3(0.2126, 0.7152, 0.0722)));
      color = mix(color, vec3(0.89, 0.95, 0.98), wake * crest * (0.12 + textureLight * 0.27));
      gl_FragColor = vec4(color, 1.0);
    }
  `;

  let frame = 0;
  let clock = 0;
  let previous = 0;
  let ready = false;
  let visible = true;
  let paused = preference.matches;
  let disposed = false;
  let program;
  let geometry;
  let texture;
  let cropUniform;
  let focusUniform;
  let timeUniform;
  let imageAspect = 1.5;
  let resizeObserver;
  let visibilityObserver;

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
  };
  const draw = () => {
    gl.uniform1f(timeUniform, clock);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
  const canAnimate = () => ready && !disposed && visible && !document.hidden && !paused && !preference.matches;
  const tick = (now) => {
    frame = 0;
    if (!canAnimate()) return;
    if (!previous) previous = now;
    const delta = now - previous;
    // Cap at 30 fps and avoid a time jump when the page resumes.
    if (delta >= 1000 / 30) {
      clock += Math.min(delta / 1000, 0.1);
      previous = now;
      draw();
    }
    frame = requestAnimationFrame(tick);
  };
  const sync = () => {
    stop();
    button.hidden = !ready || preference.matches;
    button.textContent = paused ? "Reproducir animación" : "Pausar animación";
    if (canAnimate()) frame = requestAnimationFrame(tick);
  };
  const resize = () => {
    if (!ready || disposed) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, 2200 / bounds.width);
    canvas.width = Math.round(bounds.width * ratio);
    canvas.height = Math.round(bounds.height * ratio);
    const aspect = bounds.width / bounds.height;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(cropUniform, Math.min(1, aspect / imageAspect), Math.min(1, imageAspect / aspect));
    gl.uniform2f(focusUniform, bounds.width < 700 ? 0.68 : 0.5, 0.5);
    draw();
  };
  const fallback = () => {
    stop();
    ready = false;
    disposed = true;
    canvas.classList.remove("is-ready");
    button.hidden = true;
    resizeObserver?.disconnect();
    visibilityObserver?.disconnect();
    if (texture) gl.deleteTexture(texture);
    if (geometry) gl.deleteBuffer(geometry);
    if (program) gl.deleteProgram(program);
  };
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error("Ocean shader unavailable");
    }
    return shader;
  };

  const photo = new Image();
  photo.onload = () => {
    try {
      const vertex = compile(gl.VERTEX_SHADER, vertexSource);
      const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
      program = gl.createProgram();
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Ocean program unavailable");
      gl.useProgram(program);

      geometry = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, "position");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

      // Resize only the GPU texture; preserve the supplied file unchanged.
      imageAspect = photo.naturalWidth / photo.naturalHeight;
      const textureSize = Math.min(2560, gl.getParameter(gl.MAX_TEXTURE_SIZE), photo.naturalWidth);
      const source = document.createElement("canvas");
      source.width = textureSize;
      source.height = Math.round(textureSize / imageAspect);
      source.getContext("2d").drawImage(photo, 0, 0, source.width, source.height);
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform1i(gl.getUniformLocation(program, "photo"), 0);
      cropUniform = gl.getUniformLocation(program, "crop");
      focusUniform = gl.getUniformLocation(program, "focus");
      timeUniform = gl.getUniformLocation(program, "time");
      ready = true;
      resize();
      if (gl.getError() !== gl.NO_ERROR) throw new Error("Ocean texture unavailable");
      canvas.classList.add("is-ready");
      if ("ResizeObserver" in window) {
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(hero);
      } else window.addEventListener("resize", resize);
      if ("IntersectionObserver" in window) {
        visibilityObserver = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          sync();
        });
        visibilityObserver.observe(hero);
      }
      sync();
    } catch {
      fallback();
    }
  };
  photo.onerror = fallback;
  photo.src = canvas.dataset.image;
  button.addEventListener("click", () => {
    paused = !paused;
    sync();
  });
  preference.addEventListener("change", () => {
    paused = preference.matches;
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  canvas.addEventListener("webglcontextlost", fallback);
})();
