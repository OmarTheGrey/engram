// The inspector's entry: the generated client on the page's own origin, which
// is the server that served it (ADR 0027). No StrictMode: its doubled effects
// in development would make each lane read twice, and every read is an event.
//
// Card E8.8: a key given as the whole address fragment `#key=<credential>` is
// taken into memory and the address loses it before the page renders or
// calls anything; every call sends it (credential.ts).
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { createEngramClient } from "./api/index.ts";
import { type KeyHolder, takeKey, withKey } from "./credential.ts";
import "./style.css";

const credential: KeyHolder = { key: undefined };
takeKey(credential, window);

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
