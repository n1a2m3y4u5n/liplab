cd /d/work/liplab-next/_tools/design-lab/round5/web/_perf
export PATH="/c/Program Files/nodejs:$PATH"
./bench.sh before-chr4 chromium 4 http://127.0.0.1:5393 "mode=speak" 3 CORES=6
./bench.sh after-chr4 chromium 4 http://127.0.0.1:5391 "mode=speak" 3 CORES=6
./bench.sh before-wk webkit 1 http://127.0.0.1:5393 "mode=speak" 3 CORES=6
./bench.sh after-wk webkit 1 http://127.0.0.1:5391 "mode=speak" 3 CORES=6
echo ALLDONE
