cd /d/work/liplab-next/_tools/design-lab/round5/web/_perf
export PATH="/c/Program Files/nodejs:$PATH"
./bench.sh before-sw chromium 1 http://127.0.0.1:5393 "mode=speak" 2 CORES=6 GPU=sw
./bench.sh after-sw-auto chromium 1 http://127.0.0.1:5391 "mode=speak" 2 CORES=6 GPU=sw
./bench.sh after-sw-mid chromium 1 http://127.0.0.1:5391 "mode=speak&q=mid" 2 CORES=6 GPU=sw
./bench.sh after-sw-low chromium 1 http://127.0.0.1:5391 "mode=speak&q=low&qstep=3" 2 CORES=6 GPU=sw
./bench.sh after-chr4b chromium 4 http://127.0.0.1:5391 "mode=speak" 4 CORES=6
./bench.sh before-chr4b chromium 4 http://127.0.0.1:5393 "mode=speak" 4 CORES=6
./bench.sh after-chr4-low chromium 4 http://127.0.0.1:5391 "mode=speak&q=low" 3 CORES=6
./bench.sh after-chr4-high chromium 4 http://127.0.0.1:5391 "mode=speak&q=high" 3 CORES=6
./bench.sh after-wkb webkit 1 http://127.0.0.1:5391 "mode=speak" 4 CORES=6
./bench.sh before-wkb webkit 1 http://127.0.0.1:5393 "mode=speak" 4 CORES=6
echo SWDONE
