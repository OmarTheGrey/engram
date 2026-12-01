// The inspector's entry: the generated client on the page's own origin, which
// is the server that served it (ADR 0027). No StrictMode: its doubled effects
// in development would make each lane read twice, and every read is an event.
//
// Card E8.8: a key given in the address as `#key=<credential>` is taken into
// memory and the address loses it at once; every call sends it (credential.ts).
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { createEngramClient } from "./api/index.ts";
import { type KeyHolder, keyFromHash, withKey } from "./credential.ts";
import "./style.css";

const credential: KeyHolder = { key: undefined };
const given = keyFromHash(window.location.hash);
if (given.rest !== window.location.hash) {
  credential.key = given.key;
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${window.location.search}${given.rest}`,
  );
}

const root = document.getElementById("root");
if (root === null) throw new Error("the page has no #root element");
createRoot(root).render(
  <App
    client={createEngramClient({
      baseUrl: window.location.origin,
      fetch: withKey(credential, (request) => fetch(request)),
    })}
    credential={credential}
  />,
);
