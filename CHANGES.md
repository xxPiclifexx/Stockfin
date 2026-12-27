# Stockfin 2.1

Stockfin was called Maxout until 27 December 2026. Only the name changed; the engine is the same.

Stockfin is a modified version of Stockfish and is distributed under the GNU GPL v3
(see Copying.txt). Changes were made in December 2026.

- Base: Stockfish development code of 26 December 2026.
- Network: nn-36f9fbc7c134.nnue, the Stockfish network of 25 December 2026, unchanged.
- Quiet history split by whether the from and to squares are attacked. The idea is
  used by Reckless, Integral, Berserk, PlentyChess and Pawnocchio.
- Moves are reduced more when the hash move scored far above what the singular
  search found for them. The idea comes from Reckless.
- The parameters of these two additions were tuned with SPSA over about 9,500 games.
- Fixed a startup crash on systems that report no processors or cache members that
  do not exist (some virtual machines, Wine).
- Defaults: all CPU threads and 256 MB of hash.

Build: cd src && make -j profile-build ARCH=native   (needs the network file in src/).
The network is not in the source archive: run the finished engine, type `export_net`
and put nn-36f9fbc7c134.nnue in src/.
Universal Windows builds with MinGW GCC 13 need -Wl,--allow-multiple-definition in the
final link. The Mac and ARM builds were made with `zig c++` 0.17.1 at -O3, without
profile-guided optimization.

## Test results (3 s + 0.03 s, 1 thread, 16 MB hash, UHO openings, wins from Stockfin 2.1's side)

- vs Stockfish dev of 26 Dec 2026 with the same network: games 1000 W259 L226 D515 penta [0, 105, 261, 130, 4] elo +11.5 [+0.7,+22.2] LOS 98.18%
- vs Stockfin 2.0: games 800 W204 L206 D390 penta [1, 91, 217, 91, 0] elo -0.9 [-12.5,+10.7] LOS 44.17%

2.1 did not measurably beat 2.0 in this match.

## Web version (WebAssembly)

The search and the network are the same as in Stockfin 2.1: `bench` gives 2488899 in all four builds.

- `src/wasm_main.cpp`: entry points for web pages, `mx_init(threads)` and `mx_cmd("any UCI command")`.
- `src/thread.cpp`: `STOCKFIN_NO_THREADS` runs the search without native threads, for pages that aren't cross-origin isolated.
- `src/uci.cpp`: the command loop's body is now `UCIEngine::execute`.
- `src/engine.cpp`: in a browser the network is loaded straight into place, and Hash starts at 16 MB.
- `web/build.sh` builds the four engines with Emscripten 4.0.9 and Binaryen 121.
