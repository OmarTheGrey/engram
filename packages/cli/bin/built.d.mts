// The types of ./built.mjs, for the build, doctor and the tests.

/** One file of the built form: its name in the build's folder, its size and its sha256. */
export type Output = [name: string, size: number, sha256: string];

/** dist/built.json. */
export interface Built {
  format: number;
  /** The build's folder under dist. */
  folder: string;
  /** The file in it that is run. */
  entry: string;
  /** Every file it was made from: its path from the checkout, its size, its time and its sha256. */
  inputs: [path: string, size: number, mtimeMs: number, sha256: string][];
  /** Which of them, by place, the hook's own part is made from. */
  hook: number[];
  /** Every file it is made of, the source maps aside. */
  outputs: Output[];
  /** Which of them, by place, the hook's own part is. */
  hookOutputs: number[];
}

/** The built form as it stands: used only when current. */
export type BuiltState =
  | {
      state: "current";
      entry: string;
      cache: string;
      /** How many sources had to be read, their times being others than when it was built. */
      touched: number;
    }
  | { state: "absent" }
  | { state: "stale"; why: string };

export declare const REPO: string;
export declare const DIST: string;
export declare const FORMAT: number;
export declare function sha256(bytes: string | Uint8Array): string;
export declare function damaged(
  folder: string,
  outputs: readonly Output[],
  hashed: boolean,
): string | undefined;
export declare function builtForm(
  part?: "hook" | "all",
  dist?: string,
  hashed?: boolean,
): BuiltState;
