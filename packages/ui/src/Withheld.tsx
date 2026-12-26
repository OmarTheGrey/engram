// The withheld-recall panel (card GV24): per purpose, the guards made and
// those that found nothing, and per purpose and category the active items no
// clearance for that purpose reaches (POST /guard/withheld). Counts only,
// never an item, actor or scope, in steps of five; one from 1 to the minimum
// less one is not shown. One act can still move a count across a step, which
// the page says. The counts are the operator's: a viewer the
// operator did not name is refused, and under responses.noninterference no
// one is answered, which the page says.
import { plainText, withheldTable } from "@engram/view";
import { useEffect, useState } from "react";
import type { EngramClient, WithheldResponse } from "./api/index.ts";
import { useRefresh } from "./console/live.ts";
import { Load, type Loaded, Page, Panel } from "./console/parts.tsx";
import { fetchWithheld, loaded, OPERATOR } from "./govern-data.ts";

export function Withheld({ client }: { client: EngramClient }) {
  const [minimum, setMinimum] = useState(5);
  const [counts, setCounts] = useState<Loaded<WithheldResponse>>({ state: "loading" });
  const refresh = useRefresh();
  useEffect(() => {
    let live = true;
    void refresh;
    void loaded(fetchWithheld(client, minimum), OPERATOR).then((v) => live && setCounts(v));
    return () => {
      live = false;
    };
  }, [client, minimum, refresh]);
  return (
    <Page
      title="Withheld recall"
      summary="What clearance costs recall: per purpose, the guards that found nothing and the items no clearance for it reaches."
      about="Counts only, never an item, an actor or a scope, in steps of five: the guards' read events by the purpose each declared, and the active items no clearance entry for a purpose reaches."
      routes={["POST /guard/withheld"]}
      actions={
        <label className="form-row">
          Smallest count shown
          <select
            value={minimum}
            onChange={(e) => setMinimum(Number(e.target.value))}
            data-testid="withheld-minimum"
          >
            {[5, 10, 20, 50].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      }
      testid="withheld"
    >
      <Load
        value={counts}
        what="the withheld-recall counts"
        next={{
          refused:
            "ask the operator to name you with --stats-reader, or read them in process (memory_withheld_counts)",
          unanswered:
            "the operator reads them on a server without --noninterference (memory_withheld_counts)",
        }}
        ready={(w) => {
          const t = withheldTable(w);
          return (
            <>
              {!w.clearance && (
                <p className="panel-state" data-testid="withheld-off">
                  The policy {w.policy} turns clearance off, so nothing is cut by it; guards are
                  still counted per purpose.
                </p>
              )}
              <Panel
                title="Per purpose"
                note={`Counts go in steps of ${w.step}; enough guards of your own can still tell an exact count.`}
                wide
                testid="withheld-panel"
              >
                <div className="datatable-scroll">
                  <table className="withheld-table" data-testid="withheld-table">
                    <caption className="sr-only">Withheld recall per purpose and category</caption>
                    <thead>
                      <tr>
                        <th scope="col">Purpose</th>
                        <th scope="col" className="right">
                          Guards
                        </th>
                        <th scope="col" className="right">
                          Found nothing
                        </th>
                        {t.categories.map((c) => (
                          <th scope="col" className="right" key={c}>
                            Cut in {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {t.rows.map((r) => (
                        <tr key={r.purpose} data-testid="withheld-row" data-purpose={r.purpose}>
                          <th scope="row">{r.purpose}</th>
                          <td className={`right num${r.guards.value === null ? " cell-null" : ""}`}>
                            {r.guards.text}
                          </td>
                          <td
                            className={`right num${r.releasedNothing.value === null ? " cell-null" : ""}`}
                          >
                            {r.releasedNothing.text}
                          </td>
                          {t.categories.map((c) => {
                            const v = r.cut[c];
                            return (
                              <td
                                key={c}
                                className={`right num${v?.value === null ? " cell-null" : ""}`}
                                data-category={c}
                              >
                                {v?.text ?? "-"}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details className="about">
                  <summary>What is counted, and what is not</summary>
                  <ul className="notes" data-testid="withheld-notes">
                    <li>
                      {`A count from 1 to ${w.minimum - 1} is not shown, nor one whose rest of a known total would be a few.`}
                    </li>
                    <li>
                      One act can still move a count across a step, and a reader can arrange it:
                      enough guards of your own bring a count to the edge of a step, which tells its
                      exact count, and the next act of anyone then shows.
                    </li>
                    {w.notes.map((n) => (
                      <li key={n}>{plainText(n)}</li>
                    ))}
                  </ul>
                </details>
              </Panel>
            </>
          );
        }}
      />
    </Page>
  );
}
