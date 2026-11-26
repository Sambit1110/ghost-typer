// Tiny confetti burst on a full-screen canvas. No dependencies.
// Physics runs on real time, so it looks the same at any frame rate.
const canvas = document.getElementById("confetti");
const ctx = canvas.getContext("2d");
// Colours come from the page theme: ink, grey and the accent red.
function palette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  return [v("--ink"), v("--ink"), v("--ghost"), v("--line-2"), v("--bad")];
}
const LIFE_MS = 3200;
let parts = [];
let raf = 0;
let last = 0;

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function burst() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  resize();
  const COLORS = palette();
  const n = Math.min(160, Math.round(innerWidth / 6));
  for (let i = 0; i < n; i++) {
    const fromLeft = i % 2 === 0;
    parts.push({
      x: fromLeft ? -10 : innerWidth + 10,
      y: innerHeight * (0.55 + Math.random() * 0.3),
      vx: (fromLeft ? 1 : -1) * (360 + Math.random() * 540), // px/s
      vy: -(540 + Math.random() * 660),
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 24, // rad/s
      w: 6 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      c: COLORS[(Math.random() * COLORS.length) | 0],
      age: 0,
    });
  }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
}

export function clearConfetti() {
  parts = [];
  cancelAnimationFrame(raf);
  raf = 0;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.y < innerHeight + 40 && p.age < LIFE_MS);
  for (const p of parts) {
    p.age += dt * 1000;
    p.vy += 1150 * dt;           // gravity
    p.vx *= Math.pow(0.4, dt);   // air drag
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.r += p.vr * dt;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.r);
    ctx.fillStyle = p.c;
    ctx.globalAlpha = Math.max(0, 1 - p.age / LIFE_MS);
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
    ctx.restore();
  }
  if (parts.length) raf = requestAnimationFrame(frame);
  else { raf = 0; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}
