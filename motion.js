// Motion layer for Ghost Typer: split-text reveals, scroll-linked effects,
// a velocity-reactive marquee, count-ups and a cursor ring.
// Everything uses transform/opacity/clip-path and respects reduced motion.

export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(pointer: fine)").matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- split text into masked characters or words ----------
function split(el) {
  const mode = el.dataset.split; // "chars" | "words"
  const text = el.textContent;
  el.setAttribute("aria-label", text.trim());
  el.textContent = "";
  const parts = mode === "words" ? text.split(/(\s+)/) : [...text];
  let i = 0;
  for (const part of parts) {
    if (/^\s+$/.test(part)) { el.append(" "); continue; }
    const mask = document.createElement("span");
    mask.className = "sx-mask";
    mask.setAttribute("aria-hidden", "true");
    const inner = document.createElement("span");
    inner.className = "sx";
    inner.textContent = part;
    inner.style.setProperty("--i", i++);
    mask.append(inner);
    el.append(mask);
  }
}

// ---------- count-up ----------
export function countTo(node, to, { duration = 1200, decimals = 0, suffix = "" } = {}) {
  if (reduceMotion || !isFinite(to)) { node.textContent = (isFinite(to) ? to.toFixed(decimals) : "—") + (isFinite(to) ? suffix : ""); return; }
  const t0 = performance.now();
  const step = (now) => {
    const p = clamp((now - t0) / duration, 0, 1);
    const e = 1 - Math.pow(1 - p, 4);
    node.textContent = (to * e).toFixed(decimals) + suffix;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function initMotion() {
  document.querySelectorAll("[data-split]").forEach(split);

  // ----- reveal on enter -----
  const targets = document.querySelectorAll(".reveal, [data-split], .rule, .mask-up, [data-count], .history-list");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    targets.forEach((n) => n.classList.add("in"));
    document.querySelectorAll("[data-count]").forEach((n) => n.dispatchEvent(new CustomEvent("count")));
  } else {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        en.target.classList.add("in");
        if (en.target.hasAttribute("data-count")) en.target.dispatchEvent(new CustomEvent("count"));
        io.unobserve(en.target);
      }
    }, { rootMargin: "0px 0px -10% 0px", threshold: 0.12 });
    targets.forEach((n) => io.observe(n));
  }

  // ----- scroll-linked effects -----
  const progress = document.getElementById("progress");
  const nav = document.getElementById("nav");
  const toTop = document.getElementById("toTop");
  const hero = document.querySelector(".hero");
  const drift = [...document.querySelectorAll("[data-drift]")];
  const fadeOut = [...document.querySelectorAll("[data-hero-fade]")];
  const parallax = [...document.querySelectorAll("[data-speed]")];
  const track = document.querySelector(".marquee-track");

  let lastY = scrollY, velocity = 0, dir = 1, offset = 0, lastT = performance.now();
  let trackWidth = track ? track.scrollWidth / 2 : 0;
  addEventListener("resize", () => { trackWidth = track ? track.scrollWidth / 2 : 0; });

  // Position-based effects depend only on scrollY, so they also run straight
  // from the scroll event and can never lag behind a throttled frame loop.
  function applyScroll() {
    const y = scrollY;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (progress) progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    nav?.classList.toggle("scrolled", y > 8);
    toTop?.classList.toggle("show", y > innerHeight * 0.8);
    if (reduceMotion) return;
    // hero lines drift apart and the subtitle fades as you leave
    if (hero) {
      const h = hero.offsetHeight || 1;
      const p = clamp(y / h, 0, 1.2);
      for (const n of drift) n.style.transform = `translate3d(${p * parseFloat(n.dataset.drift) * 22}vw, 0, 0)`;
      for (const n of fadeOut) n.style.opacity = String(clamp(1 - p * 1.6, 0, 1));
    }
    // gentle parallax
    for (const n of parallax) {
      const r = n.getBoundingClientRect();
      const mid = r.top + r.height / 2 - innerHeight / 2;
      n.style.transform = `translate3d(0, ${(-mid * parseFloat(n.dataset.speed)).toFixed(1)}px, 0)`;
    }
  }
  addEventListener("scroll", applyScroll, { passive: true });
  addEventListener("resize", applyScroll);
  applyScroll();

  // The marquee is time-based, so it lives in the frame loop.
  function frame(now) {
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    const y = scrollY;
    const dy = y - lastY;
    lastY = y;
    if (dy) dir = dy > 0 ? 1 : -1;
    velocity = lerp(velocity, dy / Math.max(dt, 0.001), 0.12);

    if (!reduceMotion) {
      // marquee: base speed plus scroll velocity, direction follows scrolling
      if (track && trackWidth) {
        const speed = 60 + Math.min(Math.abs(velocity) * 0.35, 900);
        offset += speed * dt * dir;
        offset = ((offset % trackWidth) + trackWidth) % trackWidth;
        const skew = clamp(velocity * 0.004, -8, 8);
        track.style.transform = `translate3d(${-offset}px, 0, 0) skewX(${-skew}deg)`;
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ----- cursor ring (desktop, motion allowed) -----
  if (finePointer && !reduceMotion) {
    const ring = document.getElementById("cursor");
    let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my, shown = false;
    addEventListener("pointermove", (e) => {
      mx = e.clientX; my = e.clientY;
      if (!shown) { shown = true; rx = mx; ry = my; ring.classList.add("on"); }
      const t = e.target instanceof Element ? e.target : null;
      ring.classList.toggle("hover", !!t?.closest("a, button, label, [role=radio]"));
      ring.classList.toggle("text", !!t?.closest(".text-window"));
    }, { passive: true });
    document.addEventListener("pointerleave", () => { ring.classList.remove("on"); shown = false; });
    addEventListener("pointerdown", () => ring.classList.add("down"));
    addEventListener("pointerup", () => ring.classList.remove("down"));
    (function follow() {
      rx = lerp(rx, mx, 0.2); ry = lerp(ry, my, 0.2);
      ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      requestAnimationFrame(follow);
    })();
  }
}
