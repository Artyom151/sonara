// Fixed identities in a folded ribbon. Each point has a depth, phase and luminance.
function ribbon(canvas, live = false) {
  const ctx = canvas.getContext("2d"),
    { sin, cos, pow } = Math;
  let seed = 812;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const points = Array.from({ length: 40000 }, (_, i) => {
    const dust = i < 2600;
    return {
      u: rand() * 1.36 - 0.68,
      v: rand() * 2 - 1,
      phase: rand() * 6.28,
      dust,
      fuzz: (rand() - 0.5) * (0.012 + pow(rand(), 7) * 0.29),
      light: pow(rand(), 3),
      layer: i % 3,
    };
  });
  let buffer;
  return (time, zoom = 1, pan = 0) => {
    const w = canvas.width,
      h = canvas.height,
      t = time * 0.41;
    if (!buffer || buffer.width !== w || buffer.height !== h)
      buffer = ctx.createImageData(w, h);
    const p = buffer.data;
    p.fill(0);
    const unit = Math.min(w / 1450, h / 740),
      mobile = w < h;
    for (const a of points) {
      let { u, v, phase, dust, light, layer } = a;
      u += 0.012 * sin(t + v * 2 + phase * 0.05);
      const z = 0.2 * sin(7 * u + t + v * 1.6) + 0.15 * v + 0.1 * layer;
      const perspective = zoom / (1 - 0.36 * z);
      const x = 0.5 + u * perspective + pan * z;
      if (x < 0 || x >= 1) continue;
      const edge = sin(4.65 * u) ** 2;
      const strand = live && layer === 1 && light < 0.64 && !dust;
      if (strand) v = Math.round(v * 8) / 8;
      const k = 10 * u + t * 0.66 + layer * 1.21;
      let y =
        0.747 -
        0.234 * edge +
        0.059 * sin(k + v * 1.7) +
        0.042 * cos(15 * u - t + v * 1.5) +
        v * (0.038 + 0.105 * edge) * cos(6 * u + t * 0.58 + layer * 0.6) +
        a.fuzz * (strand ? 0.04 : 1) +
        0.003 * sin(phase + t * 2);
      if (mobile) y = 0.71 + (y - 0.7) * 0.54;
      y = 0.65 + (y - 0.65) * perspective;
      if (dust) y = (v + 1) * 0.5 + 0.02 * sin(phase + t);
      if (y < 0 || y >= 1) continue;
      const X = x * w,
        Y = y * h,
        ix = X | 0,
        iy = Y | 0;
      const white = dust
        ? 0.75
        : Math.max(0, cos(k * 0.7 + v + layer * 2)) ** 4 * 0.62 + light * 0.23;
      const b =
        (strand ? 2.3 : 1) *
        (dust ? 0.35 : 1) *
        ((live ? 0.29 : 0.18) + light * 1.2) *
        (layer === 1 ? 1.32 : 0.85) *
        perspective;
      const radius = Math.max(0.82, (0.58 + light * 0.55) * unit * perspective);
      const r = radius | 0;
      for (let j = -r; j <= r + 1; j++)
        for (let i = -r; i <= r + 1; i++) {
          const d = ((ix + i - X) ** 2 + (iy + j - Y) ** 2) / (radius * radius);
          if (d >= 1) continue;
          const n = ((iy + j) * w + ix + i) * 4,
            s = (1 - d) * b;
          p[n] += (24 + 203 * white) * s;
          p[n + 1] += (82 + 165 * white) * s;
          p[n + 2] += 255 * s;
          p[n + 3] = 255;
        }
    }
    ctx.putImageData(buffer, 0, 0);
    if (live) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.filter = "blur(" + Math.max(3, unit * 7) + "px)";
    ctx.globalAlpha = 0.72;
    ctx.drawImage(canvas, 0, 0);
    ctx.restore();
  };
}
