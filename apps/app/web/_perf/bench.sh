#!/bin/bash
# bench.sh <name> <browser> <cpu> <base> <query> <reps> [env assignments...]
name=$1; br=$2; cpu=$3; base=$4; q=$5; reps=$6; shift 6
for i in $(seq 1 $reps); do env "$@" node measure.mjs $br 820 1180 $cpu $base runs/$name-$i.json "$q" 10 --warm > runs/$name-$i.log 2>&1; done
echo done $name
