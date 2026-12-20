const { chromium } = require("playwright-core"),
  { spawn } = require("node:child_process"),
  { once } = require("node:events");
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const enc = spawn(
    "ffmpeg",
    "-loglevel error -y -f image2pipe -framerate 48 -i pipe:0 -i media/score.m4a -c:v libx264 -preset fast -crf 18 -pix_fmt yuv420p -c:a copy -movflags +faststart Sonara-landing.mp4".split(
      " ",
    ),
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const pages = await Promise.all(
    [0, 1, 2, 3].map(async () => {
      let p = await b.newPage();
      await p.goto("http://127.0.0.1:5312/film.html");
      await p.evaluate(() => ready.then(() => true));
      return p;
    }),
  );
  for (let i = 0; i < 720; i += 4) {
    const frames = await Promise.all(
      pages.map((p, j) =>
        p.evaluate(
          (t) => {
            frame(t);
            return canvas.toDataURL("image/jpeg", 0.97).split(",")[1];
          },
          (i + j) / 48,
        ),
      ),
    );
    for (const f of frames)
      if (!enc.stdin.write(Buffer.from(f, "base64")))
        await once(enc.stdin, "drain");
  }
  enc.stdin.end();
  await b.close();
  process.exitCode = (await once(enc, "close"))[0];
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
