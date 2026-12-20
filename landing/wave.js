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
  // Map particles once, in horizontal order, to keep neighbours together in flight.
  if (live) {
    const mask = document.createElement("canvas");
    mask.width = mask.height = 480;
    const ink = mask.getContext("2d");
    ink.scale(10, 10);
    ink.fill(
      new Path2D(
        "M39 7C22 3 10 10 6 24c10-7 15-12 22-13-7 5-6 10-13 15L5 31c16 4 25-2 30-13zM9 41c17 4 29-3 33-17-10 7-15 12-22 13 7-5 6-10 13-15l10-5c-16-4-25 2-30 13z",
      ),
    );
    const pixels = ink.getImageData(0, 0, 480, 480).data;
    const mark = [],
      phone = [],
      bits = atob(contourBits);
    for (let x = 0; x < 480; x++)
      for (let y = 0; y < 480; y++)
        if (pixels[(y * 480 + x) * 4 + 3] > 128)
          mark.push([x / 480 - 0.5, y / 480 - 0.5]);
    for (let x = 0; x < 227; x++)
      for (let y = 0; y < 489; y++) {
        if (!(bits.charCodeAt(y * 29 + (x >> 3)) & (128 >> (x % 8)))) continue;
        if (
          Math.hypot(
            Math.max(0, Math.abs(x - 113) - 89),
            Math.max(0, Math.abs(y - 244) - 220),
          ) > 25
        )
          continue;
        phone.push([x / 226 - 0.5, y / 488 - 0.5]);
      }
    const body = points.filter((a) => !a.dust).sort((a, b) => a.u - b.u);
    body.forEach((a, i) => {
      const sample = (list) =>
        list[Math.floor(((i + rand()) / body.length) * list.length)];
      [a.mx, a.my] = sample(mark);
      [a.px, a.py] = sample(phone);
      a.px += (rand() - 0.5) * 0.006;
      a.py += (rand() - 0.5) * 0.003;
    });
  }
  let buffer;
  return (time, zoom = 1, pan = 0, gather = 0, assemble = 0, ratio = 0.78) => {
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
      let x = 0.5 + u * perspective + pan * z;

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
      if (gather > 0 && !dust) {
        const flight = gather * (1 - gather) * 4;
        const turn = assemble * (1 - assemble) * 4;
        const angle = phase + time * 0.6 + gather * 3 + assemble * 4;
        const mist = sin(angle) * (0.0016 + Math.abs(a.fuzz) * 0.13);
        const size = Math.min(w * 0.8, h * 0.64);
        const phoneH = h * ratio;
        const curve = 0.07 * (flight + turn) * cos(angle + v);
        const dx =
          (a.mx + mist) * size * (1 - assemble) +
          ((a.px * phoneH * 390) / 844) * assemble;
        const dy =
          (a.my + mist) * size * (1 - assemble) + a.py * phoneH * assemble;
        x +=
          (0.5 + dx / w - x) * gather +
          ((curve + v * 0.08 * flight) * size) / w;
        y +=
          (0.5 + dy / h - y) * gather +
          ((sin(angle) * 0.085 * (flight + turn) + u * 0.28 * flight) * size) /
            h;
      }
      if (x < 0 || x >= 1) continue;
      if (y < 0 || y >= 1) continue;
      const X = x * w,
        Y = y * h,
        ix = X | 0,
        iy = Y | 0;
      let white = dust
        ? 0.75
        : Math.max(0, cos(k * 0.7 + v + layer * 2)) ** 4 * 0.62 + light * 0.23;
      if (!dust)
        white += (0.5 + 0.34 * sin(phase + time * 0.5) - white) * gather;
      const b =
        (1 + gather * (0.35 - assemble * 0.55)) *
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
