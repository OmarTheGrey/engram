// `make ui` builds the inspector into packages/ui/dist, which `engram serve`
// serves at / beside the API (ADR 0027, card E8.5). Everything the page loads
// is bundled into dist: no font, script or style from a CDN, and the server's
// Content-Security-Policy refuses any other origin.
//
// The console is Engram Govern. `vite build --mode frozen` (make ui-frozen)
// builds it with the frozen products' pages too, into dist-frozen, which
// nothing serves but their own browser tests: the one switch is which file
// `#frozen` resolves to (package.json, imports; src/frozen/types.ts), so the
// console that ships holds none of their code.
import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";

export default defineConfig(({ mode }) => {
  const frozen = mode === "frozen";
  return {
    root: fileURLToPath(new URL(".", import.meta.url)),
    base: "/",
    resolve: {
      conditions: [...(frozen ? ["engram-frozen"] : []), ...defaultClientConditions],
    },
    // The mode only picks the file: the build is a production one either way.
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir: frozen ? "dist-frozen" : "dist",
      emptyOutDir: true,
      // Every asset is a file of its own: no data: URL inlined into the bundle.
      assetsInlineLimit: 0,
      sourcemap: false,
    },
  };
});
