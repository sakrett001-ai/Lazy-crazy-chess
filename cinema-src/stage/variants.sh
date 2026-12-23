#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
export W=${W:-1536} LP_NUM_THREADS=${LP_NUM_THREADS:-3} OPENBLAS_NUM_THREADS=1
if [ "${1:-}" != --render-only ];then python reprise.py;fi
python shoot.py fort2 frames 0 40 & a=$!
python shoot.py feint2 frames 0 86 & b=$!
for k in fort feint; do
 if [ "$k" = fort ];then cut=40;n=222;wait "$a";else cut=86;n=279;wait "$b";fi
 for ((i=cut;i<n;i++));do
  p=$(printf "%03d.png" "$i")
  ln -sf "../${k}frames/$p" "work/${k}2frames/$p"
 done
 ffmpeg -y -loglevel error -framerate 30 -i "work/${k}2frames/%03d.png" -i "work/variations/$k.wav" -frames:v $n -c:v libx264 -preset fast -crf 17 -threads 4 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "../cinema/${k}2.mp4"
done
