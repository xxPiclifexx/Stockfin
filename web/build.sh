#!/bin/bash
# builds the four web engines

cd "$(dirname "$0")/../src"; O=${1:-$PWD/../web/engine}; mkdir -p "$O"
S=$(ls *.cpp nnue/*.cpp nnue/features/*.cpp | grep -v main.cpp | tr '\n' ' ')" wasm_main.cpp"
S="$S $(grep -q NO_TABLEBASES syzygy/tbprobe.cpp && echo syzygy/tbprobe.cpp)"
F="-std=c++20 -O3 -funroll-loops -fno-stack-protector -flto=full -Xclang -mllvm -Xclang -inline-threshold=500 -DNO_PREFETCH -DNDEBUG -DIS_64BIT -DUSE_POPCNT -DUSE_SSE41 -DUSE_SSSE3 -DUSE_SSE2 -DNO_TABLEBASES -DNNUE_EMBEDDING_OFF -DUSE_SLOPPY_ATOMICS -DARCH=wasm32 -msimd128 -msse4.1 -fno-exceptions -w $X"
L="-sINITIAL_MEMORY=64MB -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=2GB -sMODULARIZE -sEXPORT_NAME=StockfinModule -sENVIRONMENT=worker,node -sEXPORTED_FUNCTIONS=_mx_init,_mx_cmd -sEXPORTED_RUNTIME_METHODS=ccall,FS -sFORCE_FILESYSTEM -sEXIT_RUNTIME=0 --no-entry"
b(){ em++ $F $2 $S $L $3 -o $O/$1.js 2>&1 | grep -E "error|undefined" | head -20; ls -la $O/$1.*; }
for r in "" "-relaxed"; do R=""; [ -n "$r" ] && R="-mrelaxed-simd"
[ -z "$ONLY" -o "$ONLY" = one ] && b stockfin-one$r "$R -DSTOCKFIN_NO_THREADS" "-sSTACK_SIZE=8MB"
[ -z "$ONLY" -o "$ONLY" = many ] && b stockfin-many$r "$R -pthread" "-pthread -sSTACK_SIZE=3MB -sPTHREAD_POOL_SIZE=Module.threads -sPTHREAD_POOL_SIZE_STRICT=2"
done
