# Stockfin

A free, open-source chess engine built on [Stockfish](https://github.com/official-stockfish/Stockfish), for Windows, Mac, Linux and the web browser.

Stockfin is an independent, modified version. It is not made or endorsed by the Stockfish team. (The names are one letter apart: this is Stock**fin**.)

## Download

Get the finished engine from the **Releases** page. The neural network is built in.

| File | For |
| --- | --- |
| `Stockfin-Windows.zip` | Windows, 64-bit |
| `Stockfin-Mac.zip` | Apple silicon and Intel Macs |
| `Stockfin-Linux.zip` | Linux on Intel/AMD and ARM |
| `Stockfin-Web.zip` | Play in the browser, or put it on your own site |

The desktop engine has no board of its own. Add it as a UCI engine in En Croissant, Cute Chess, Nibbler, Arena or BanksiaGUI. To just play, use `Stockfin-Web.zip`.

## What's different from Stockfish

- Move ordering takes into account whether a piece is moving away from, or into, an attack.
- Moves are reduced more when the hash move is far better than the alternatives.
- Both were tuned over about 9,500 games.
- Uses all CPU threads and 256 MB of hash from the start.
- Runs in the browser with WebAssembly, on several cores where the browser allows it.

Stockfin 2.1 was modified in December 2026, starting from the Stockfish development code of 26 December 2026, with the faster network update code of 27 December 2026 added. It also fixes a startup crash on some virtual machines.

## Strength

1,000 games against the Stockfish development version of 26 December 2026, both using the same network, at 3 s + 0.03 s on one thread:

| Won | Lost | Drawn | Elo |
| --- | --- | --- | --- |
| 259 | 226 | 515 | +11.5 (95% range: +0.7 to +22.2) |

This is our own fast test, not an official rating. It was played before the faster network code was added. That code plays the same moves and made the Linux build about 4% faster on our test machine.

## Build it yourself

    cd src
    make -j profile-build ARCH=native

This makes `src/stockfish` (the build still uses that file name).

The network (`nn-36f9fbc7c134.nnue`) is too big for this repository. The build tries to download it. If that fails, run the finished engine, type `export_net`, and put the file in `src/`.

The browser version is built with `web/build.sh` (Emscripten 4.0.9). Its page is in `web/page`.

## Credits and license

Stockfin is based on Stockfish by the Stockfish developers (see [AUTHORS](AUTHORS)) and uses their neural network. Some ideas come from the open-source engines Reckless, Integral, Berserk, PlentyChess and Pawnocchio. The chess pieces on the web page are by Colin M.L. Burnett.

Free software under the [GNU General Public License v3](Copying.txt).
