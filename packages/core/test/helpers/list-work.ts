// How much a piece of code looks through lists, counted (card GV66): each
// element a search of an array asks about, and each element `includes` and
// `indexOf` pass. A loop that looks for every element among all of them counts
// the square of its length; one that looks each up counts next to nothing. The
// code runs as it is: the searches are the engine's own, watched.

type Search = "some" | "find" | "findIndex" | "includes" | "indexOf";
const CALLED: readonly Search[] = ["some", "find", "findIndex"];
const PASSED: readonly Search[] = ["includes", "indexOf"];

/** What `run` looked through. Nothing else may run meanwhile: a test awaits it alone. */
export async function listWork(run: () => unknown): Promise<number> {
  const list = Array.prototype as unknown as Record<Search, (...args: unknown[]) => unknown>;
  const own = new Map([...CALLED, ...PASSED].map((name) => [name, list[name]] as const));
  let n = 0;
  for (const name of CALLED) {
    const real = own.get(name) as (...args: unknown[]) => unknown;
    list[name] = function (this: unknown[], ask: unknown, self: unknown) {
      const counted = (...args: unknown[]) => {
        n++;
        return (ask as (...args: unknown[]) => unknown).apply(self, args);
      };
      return real.call(this, counted);
    };
  }
  for (const name of PASSED) {
    const real = own.get(name) as (...args: unknown[]) => unknown;
    list[name] = function (this: unknown[], ...args: unknown[]) {
      const found = real.apply(this, args);
      const at =
        name === "indexOf" ? (found as number) : found === true ? this.indexOf(args[0]) : -1;
      if (name === "indexOf" || found !== true) n += at === -1 ? this.length : at + 1;
      return found;
    };
  }
  try {
    await run();
  } finally {
    for (const [name, real] of own) list[name] = real;
  }
  return n;
}

/** What `run` looks through for `n` elements and for four times as many: four times, never sixteen. */
export async function growthOfWork(run: (n: number) => () => unknown, n: number) {
  // What is made for the run is made before it is watched.
  const [small, large] = [run(n), run(4 * n)];
  return { small: await listWork(small), large: await listWork(large) };
}
