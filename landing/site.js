const $ = (s) => document.querySelector(s);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const canvas = $("canvas"),
  draw = ribbon(canvas, true),
  motion = $("#motion"),
  audio = $("audio"),
  sound = $("#sound"),
  dialog = $("dialog"),
  video = $("video");
let paused = reduced.matches,
  visible = true,
  last = 0,
  clock = 0,
  raf,
  pan = 0,
  target = 0;
function animate(now) {
  if (!paused && visible && !dialog.open && !document.hidden) {
    clock += Math.min(0.05, (now - last) / 1000);
    pan += (target - pan) * 0.05;
    last = now;
    draw(clock, 1, pan);
    raf = requestAnimationFrame(animate);
  }
}
function refresh() {
  cancelAnimationFrame(raf);
  motion.setAttribute(
    "aria-label",
    paused ? "Включить анимацию" : "Приостановить анимацию",
  );
  motion.innerHTML = paused
    ? '<svg><use href="#play"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M8 5v14m8-14v14"/></svg>';
  raf = requestAnimationFrame(animate);
}
function resize() {
  const scale = Math.min(devicePixelRatio * 1.35, 1700 / innerWidth, 2);
  canvas.width = canvas.clientWidth * scale;
  canvas.height = canvas.clientHeight * scale;
  draw(clock, 1, pan);
}
resize();
window.addEventListener("resize", resize);
window.addEventListener(
  "pointermove",
  (e) => (target = (e.clientX / innerWidth - 0.5) * 0.12),
);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  refresh();
}).observe(canvas);
document.addEventListener("visibilitychange", refresh);
motion.onclick = () => {
  paused = !paused;
  refresh();
};
reduced.onchange = () => {
  paused = reduced.matches;
  refresh();
};
audio.volume = 0.55;
sound.onclick = () => (audio.paused ? audio.play() : audio.pause());
audio.onplay = audio.onpause = () => {
  sound.lastElementChild.textContent = audio.paused
    ? "Включить звук"
    : "Выключить звук";
  sound.setAttribute("aria-pressed", String(!audio.paused));
};
let resume;
$("#watch").onclick = () => {
  resume = !audio.paused;
  audio.pause();
  dialog.showModal();
  refresh();
  video.currentTime = 0;
  video.play().catch(() => {});
};
dialog.onclick = (e) => {
  if (e.target !== video) dialog.close();
};
dialog.onclose = () => {
  video.pause();
  if (resume) audio.play();
  refresh();
};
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
if (!reduced.matches) {
  const show = new IntersectionObserver((entries) => {
    for (const e of entries)
      if (e.isIntersecting) {
        e.target.animate(
          [
            { opacity: 0, translate: "0 42px" },
            { opacity: 1, translate: "0" },
          ],
          { duration: 780, easing: "cubic-bezier(.16,1,.3,1)" },
        );
        show.unobserve(e.target);
      }
  });
  document
    .querySelectorAll("h2,.stage,.display,details")
    .forEach((el) => show.observe(el));
}
