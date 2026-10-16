#!/bin/bash
# Join <screen>-syncfusion.png and <screen>-native.png into one <screen>-pair.png
# (Syncfusion left, NativeCal right) for reading side by side.
#   scripts/nativecal-parity-pair.sh <profile> [screen...]
profile=$1; shift
dir=snapshots/nativecal-parity/$profile
screens=("$@")
if [ ${#screens[@]} -eq 0 ]; then
  for f in $dir/*-syncfusion.png; do b=$(basename "$f" -syncfusion.png); screens+=("$b"); done
fi
for s in "${screens[@]}"; do
  magick "$dir/$s-syncfusion.png" "$dir/$s-native.png" +append "$dir/$s-pair.png"
done
