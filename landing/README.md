# Sonara landing

Serve this directory as a static site. From this folder run
`python -m http.server 5312 --bind 127.0.0.1` and open http://127.0.0.1:5312/.
No app server, secrets or bundler required. Update the pinned release in index.html and site.js together.

## Film
With the server running, use Node with playwright-core and its matching Chromium, Python 3 and FFmpeg. Run from this folder.

```sh
python score.py | ffmpeg -y -f s16le -ar 48000 -ac 2 -i - -b:a 192k media/score.m4a
node render.cjs
ffmpeg -y -i Sonara-landing.mp4 -vf scale=1280:720 -crf 23 -preset fast -c:a copy -movflags +faststart media/sonara.mp4
```

film.html contains the timeline. wave.js projects the point cloud for the landing and the film. Screens are demo captures of Sonara with sample listening history. Local Inter and Unbounded font licenses are in media/.
