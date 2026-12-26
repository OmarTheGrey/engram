// The build of the console the frozen products' browser tests run on
// (packages/ui/src/frozen/types.ts, `make ui-frozen`): the same names a test
// takes from workspace.ts, over dist-frozen. Nothing else serves that folder.
import { fileURLToPath } from "node:url";
import { listen as serve, builtUi as uiAt } from "@engram/server";

export const UI_DIST = fileURLToPath(new URL("../dist-frozen", import.meta.url));
export const builtUi = (dir: string = UI_DIST): string | null => uiAt(dir);
export const listen: typeof serve = (workspace, options) =>
  serve(workspace, { ui: UI_DIST, ...options });
