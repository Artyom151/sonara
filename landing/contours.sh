#!/bin/sh
set -eu
# 1-bit rows, 29 bytes per row including padding.
magick media/player.webp -resize 225x487! -colorspace gray -edge 1 -threshold 13% -bordercolor white -border 1 -depth 1 gray:- | base64 -w0 | sed 's/^/const contourBits = "/;s/$/";/' > contours.js
