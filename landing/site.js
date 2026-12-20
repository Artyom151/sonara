const $ = (s) => document.querySelector(s);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const scene = $(".scene"),
  canvas = $("canvas"),
  draw = ribbon(canvas, true),
  download = $("#download");
const intro = $(".intro"),
  base = $(".base"),
  player = $(".resolve");
const ease = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
let progress = 0,
  clock = 0,
  last = 0,
  raf = 0,
  pan = 0,
  target = 0,
  dirty = true;
const reveals = [
  ...document.querySelectorAll(
    ".copy,.stage,#features h2,.features,.display,#faq h2,details,#download h2,#download .choices a",
  ),
];
function update(now) {
  raf = 0;
  if (document.hidden) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const height = scene.clientHeight;
  const travel = $("#top").offsetHeight - height;
  const goal = travel > 0 ? Math.min(1, Math.max(0, scrollY / travel)) : 0;
  // Dampen wheel steps without delaying anchors or the end of the sticky scene.
  const delta = goal - progress;
  progress =
    reduced.matches || Math.abs(delta) < 0.0008 || scrollY > travel
      ? goal
      : progress + delta * (1 - Math.exp(-dt * 21));
  const bottom = download.getBoundingClientRect().top < innerHeight;
  const hero = scene.getBoundingClientRect().bottom > 0;
  if (dirty || delta) {
    const fade = ease(progress / 0.23);
    intro.style.opacity = base.style.opacity = 1 - fade;
    intro.style.translate = "0 " + -fade * 60 + "px";
    intro.inert = base.inert = fade > 0.97;
    player.style.opacity = ease((progress - 0.81) / 0.14);
    if (dirty)
      for (const el of reveals) {
        const rect = el.getBoundingClientRect();
        const amount = reduced.matches
          ? 1
          : ease(
              (innerHeight - rect.top + 48) / Math.min(innerHeight * 0.42, 330),
            );
        el.style.opacity = 0.15 + 0.85 * amount;
        el.style.transform =
          "translateY(" +
          (1 - amount) * 36 +
          "px) scale(" +
          (1 - (1 - amount) * 0.035) +
          ")";
      }
    const tilt = (el) =>
      reduced.matches
        ? 0
        : Math.min(
            1,
            Math.max(
              -1,
              (el.getBoundingClientRect().top +
                el.offsetHeight / 2 -
                innerHeight / 2) /
                innerHeight,
            ),
          );
    $(".phone").style.rotate = tilt($(".stage")) * 14 + "deg";

    $(".display img").style.rotate = "x " + tilt($(".display")) * 22 + "deg";
    dirty = false;
  }
  if (!hero && !bottom) return;
  const host = hero ? scene : download;
  if (canvas.parentElement !== host) host.prepend(canvas);
  const scale = Math.min(devicePixelRatio * 1.35, 1700 / innerWidth, 2);
  const w = Math.floor(host.clientWidth * scale),
    h = Math.floor(host.clientHeight * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  if (!reduced.matches) {
    clock += dt;
    pan += (target - pan) * 0.05;
  }
  const gather = hero ? ease((progress - 0.045) / 0.33) : 0;
  const shape = hero ? ease((progress - 0.48) / 0.34) : 0;
  canvas.style.opacity = hero
    ? 1 - ease((progress - 0.84) / 0.12) * 0.88
    : 0.42;
  draw(clock, 1, pan, gather, shape, player.offsetHeight / height);
  if (!reduced.matches) raf = requestAnimationFrame(update);
}
function schedule() {
  dirty = true;
  if (!raf) raf = requestAnimationFrame(update);
}
window.addEventListener("scroll", schedule, { passive: true });
window.addEventListener("resize", schedule);
window.addEventListener(
  "pointermove",
  (e) => (target = (e.clientX / innerWidth - 0.5) * 0.12),
);
document.addEventListener("visibilitychange", schedule);
document.addEventListener("toggle", schedule, true);
reduced.onchange = schedule;
document.fonts.ready.then(schedule);
schedule();
const burger = $("#burger"),
  menu = $("nav");
function openMenu(open) {
  menu.classList.toggle("open", open);
  burger.setAttribute("aria-expanded", String(open));
}
burger.onclick = () => openMenu(!menu.classList.contains("open"));
document.addEventListener("click", (e) => {
  if (e.target !== burger) openMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") openMenu(false);
});
for (const btn of document.querySelectorAll("[data-view]")) {
  const section = btn.closest("section"),
    img = section.querySelector("img");
  btn.onclick = () => {
    const key = btn.dataset.view;
    for (const b of section.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b === btn));
    img.classList.toggle(
      "compact",
      section.id === "features" && key !== "desktop",
    );
    img.alt = "Sonara — " + btn.textContent;
    img.src = "media/" + key + ".webp";
    if (!reduced.matches)
      img.animate(
        [
          { opacity: 0.3, translate: "0 18px", filter: "blur(6px)" },
          { opacity: 1, translate: "0", filter: "blur(0)" },
        ],
        { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" },
      );
  };
}
const files = {
  Android: "Sonara-2.0.2-android.apk",
  Windows: "Sonara_2.0.2_x64-setup.exe",
  macOS: "Sonara_2.0.2_universal.dmg",
  "Linux · deb": "Sonara_2.0.2_amd64.deb",
  "iOS · IPA без подписи": "Sonara-2.0.2-ios-unsigned.ipa",
};
for (const [label, file] of Object.entries(files)) {
  const a = document.createElement("a");
  a.textContent = label;
  a.href =
    "https://github.com/Artyom151/sonara/releases/download/v2.0.2/" + file;
  a.insertAdjacentHTML("beforeend", '<svg><use href="#down"/></svg>');
  $("#download .choices").append(a);
}
reveals.push(...document.querySelectorAll("#download .choices a"));
