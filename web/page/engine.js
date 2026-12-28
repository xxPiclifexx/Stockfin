// Runs Stockfin in a Web Worker. License: GNU GPL v3
// In:  { type:"start", base, threads }  then  { type:"cmd", cmd:"any UCI command" }
// Out: { type:"load", got, all } · { type:"ready", many, threads } · { type:"line", line } · { type:"error", text }
"use strict";
const NET = "nn-36f9fbc7c134.nnue", SIZE = 138360528, PARTS = 7, PART = 20000000, STORE = "stockfin-36f9fbc7c134";
// the start of each part's SHA-256, so a damaged download is always noticed
const SUMS = ["7ba59fc5d6266a03", "2fa4132373887c9e", "9e7bd36e05ca1a97", "aa94a9bbbea1f01c", "0d6f4e85ae7129fb", "27aa08291e2086c5", "98ea729c92a27ce1"];
let engine;

// a one-instruction module that only validates where relaxed SIMD exists
const RELAXED = new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,15,1,13,0,65,1,253,15,65,2,253,15,253,128,2,11]);

async function network(base) {
  let store = null;
  try { store = await caches.open(STORE); } catch {}
  const net = new Uint8Array(SIZE);
  const got = Array(PARTS).fill(0);
  let shown = 0;
  const tell = () => {
    const sum = got.reduce((a, b) => a + b);
    if (sum - shown > 5e5 || sum === SIZE) postMessage({ type: "load", got: shown = sum, all: SIZE });
  };
  const part = async i => {
    const url = new URL(`net/net-${i + 1}.bin`, base).href, want = Math.min(PART, SIZE - i * PART);
    for (let tries = 0; ; tries++) {
      try {
        const kept = store && tries === 0 ? await store.match(url).catch(() => null) : null;
        const res = kept || await fetch(url);
        if (!res.ok) throw Error(`The server answered ${res.status} for ${url.split("/").pop()}.`);
        const reader = res.body.getReader();
        let n = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (n + value.length > want) throw Error("A network file has the wrong size.");
          net.set(value, i * PART + n);
          got[i] = n += value.length;
          tell();
        }
        if (n !== want) throw Error("A network file arrived incomplete.");
        const bytes = net.slice(i * PART, i * PART + want);
        if (self.crypto && crypto.subtle) {
          const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
          if ([...h.slice(0, 8)].map(x => x.toString(16).padStart(2, "0")).join("") !== SUMS[i]) throw Error("A network file was damaged on the way.");
        }
        if (store && !kept) await store.put(url, new Response(bytes)).catch(() => {});
        return;
      } catch (e) {
        got[i] = 0;
        if (tries === 3) throw e;
        await new Promise(r => setTimeout(r, 500 << tries));
      }
    }
  };
  const queue = [...Array(PARTS).keys()];
  await Promise.all([0, 1].map(async () => { while (queue.length) await part(queue.shift()); }));
  return net;
}

async function start({ base, threads }) {
  const many = self.crossOriginIsolated === true && typeof SharedArrayBuffer !== "undefined" && threads > 1;
  const name = "stockfin-" + (many ? "many" : "one") + (WebAssembly.validate(RELAXED) ? "-relaxed" : "");
  const url = new URL(`engine/${name}.js`, base).href;
  importScripts(url);
  let net = await network(base);
  const print = line => postMessage({ type: "line", line });
  engine = await StockfinModule({
    threads, print, printErr: print, mainScriptUrlOrBlob: url,
    locateFile: f => new URL("engine/" + f, base).href
  });
  engine.FS.createDataFile("/", NET, net, true, true, true);
  net = null;
  engine.ccall("mx_init", null, ["number"], [many ? threads : 1]);
  engine.FS.unlink("/" + NET);
  postMessage({ type: "ready", many, threads: many ? threads : 1, build: name });
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "start") await start(data);
    else engine.ccall("mx_cmd", null, ["string"], [data.cmd]);
  } catch (e) {
    postMessage({ type: "error", text: String(e && e.message || e) });
  }
};
