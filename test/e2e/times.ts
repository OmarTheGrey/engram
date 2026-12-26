// How the browser tests read a page's times (times.e2e.test.ts, and
// frozen.e2e.test.ts for the frozen products' pages).
import type { Page } from "playwright";

/**
 * What of the page is a raw time, or a time element without its exact value:
 * walked in the page, over its text nodes, and the attributes read out or shown
 * on hover. A field's value, its placeholder and its hint say how to type a
 * time, and are not read.
 */
const RAW = `(() => {
  const iso = /\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d/;
  const hints = new Set([...document.querySelectorAll("input[aria-describedby]")].map((i) => i.getAttribute("aria-describedby")));
  const recorded = (el) => el.closest("[data-recorded], script, style") !== null || hints.has(el.id);
  const found = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement;
    const text = el.textContent ?? "";
    if (iso.test(walk.currentNode.data) && !recorded(el)) found.push("text: " + text.slice(0, 160));
  }
  for (const el of document.querySelectorAll("[title], [aria-label], [data-exact]"))
    for (const name of ["title", "aria-label", "data-exact"])
      if (iso.test(el.getAttribute(name) ?? "") && !recorded(el))
        found.push(name + ": " + el.getAttribute(name).slice(0, 160));
  for (const t of document.querySelectorAll("time")) {
    if (!iso.test(t.getAttribute("datetime") ?? ""))
      found.push("no datetime: " + t.textContent);
    if (!/^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d.* UTC$/.test(t.title)) found.push("no exact title: " + t.textContent);
    if (!/\\d{1,2} [A-Z][a-z]{2} \\d{4}/.test(t.textContent)) found.push("not human: " + t.textContent);
    // A day alone may say when something started, never when it ends.
    if (!/\\d\\d:\\d\\d/.test(t.textContent) && !/(?:since |^)$/.test(t.previousSibling?.textContent ?? ""))
      found.push("a day alone: " + (t.previousSibling?.textContent ?? "") + t.textContent);
    // Its zone is in the words, or in the head of the column it stands in, where that head is shown.
    if (/, \\d\\d:\\d\\d$/.test(t.textContent)) {
      const cell = t.closest("td");
      const head = cell?.closest("table")?.querySelectorAll("thead th")[cell.cellIndex];
      if (!/UTC/.test(head?.textContent ?? "") || head.getClientRects().length === 0) found.push("no zone: " + t.textContent);
    }
  }
  return [...new Set(found)];
})()`;
export const raw = async (page: Page) => ((await page.evaluate(RAW)) as string[]).join("\n");
/** The same at a phone's width, where some tables show no head. */
export const rawNarrow = async (page: Page) => {
  const before = page.viewportSize() ?? { width: 1360, height: 900 };
  await page.setViewportSize({ width: 360, height: 780 });
  const found = await raw(page);
  await page.setViewportSize(before);
  return found;
};
export const times = (page: Page) => page.locator("main time").count();
