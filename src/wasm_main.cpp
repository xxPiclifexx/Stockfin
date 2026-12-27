// Entry points of Stockfin for web pages. License: GNU GPL v3
#include <emscripten.h>
#include <iostream>
#include <memory>

#include "misc.h"
#include "tune.h"
#include "uci.h"

namespace Stockfish {
extern int wasmThreads;
}
using namespace Stockfish;

static std::unique_ptr<UCIEngine> uci;

extern "C" {
EMSCRIPTEN_KEEPALIVE void mx_init(int threads) {
    static char  name[] = "stockfin";
    static char* argv[] = {name, nullptr};
    wasmThreads         = threads;
    std::cout << engine_info() << std::endl;
    uci = std::make_unique<UCIEngine>(CommandLine(1, argv));
    Tune::init(uci->engine_options());
}
EMSCRIPTEN_KEEPALIVE void mx_cmd(const char* s) {
    uci->execute(s);
    std::cout << std::flush;
}
}
