#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
export W=${W:-1536} LP_NUM_THREADS=${LP_NUM_THREADS:-3} OPENBLAS_NUM_THREADS=1
mkdir -p ../cinema
if [ $# -eq 0 ]; then set -- walk ram fort feint; fi
for clip in "$@";do
 n=$(python -c "from chart import acts;print(acts['$clip'][0])")
 python shoot.py "$clip" frames 0 $((n/2)) >work/"$clip"-a.log 2>&1 & a=$!
 python shoot.py "$clip" frames $((n/2)) "$n" >work/"$clip"-b.log 2>&1 & b=$!
 wait "$a" || { cat work/"$clip"-a.log;exit 1; }
 wait "$b" || { cat work/"$clip"-b.log;exit 1; }
 ffmpeg -v error -y -framerate 30 -i "work/${clip}frames/%03d.png" -i "../sfx/$clip.wav" -frames:v "$n" -c:v libx264 -preset fast -threads 4 -crf 17 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "../cinema/$clip.mp4"
 date -u;ls -lh "../cinema/$clip.mp4"
done
