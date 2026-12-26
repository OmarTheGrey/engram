// The console's shell (card GV24): a sidebar of sections, a header with the
// workspace, the policy and the viewer, breadcrumbs, the time the page's
// figures are of with a Refresh, and a command palette (Ctrl+K, or / outside
// a field) that finds any page by its name, section or what it shows. Every
// page has its own address (a deep link): the palette and the sidebar only
// change the location hash. Below 900 px the pages are behind a menu button.
import { type ConsolePage, exactTime } from "@engram/view";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { crumbsOf, matchesOf, PAGES, pageOfHash, SECTIONS, titleOf } from "./pages.ts";

const CONTENT = "console-content";

export function Shell({
  hash,
  workspace,
  policy,
  noninterference,
  viewerSlot,
  asOf,
  onRefresh,
  children,
}: {
  hash: string;
  workspace: string;
  policy: string | null;
  noninterference: boolean;
  viewerSlot: ReactNode;
  /** When the server last answered this page (ISO 8601), or null while it has not. */
  asOf: string | null;
  /** Loads the page again; absent while there is no page to load. */
  onRefresh: (() => void) | undefined;
  children: ReactNode;
}) {
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  // What had the focus when the palette opened, which takes it back.
  const opener = useRef<Element | null>(null);
  const content = useRef<HTMLElement>(null);
  const current = pageOfHash(hash);
  const openPalette = useCallback(() => {
    opener.current = document.activeElement;
    setPalette(true);
  }, []);
  // The page a menu or the palette was asked for: its heading takes the focus
  // once the page is the one drawn, so a reader is told where they are.
  const chosen = useRef<string | null>(null);
  const [choices, setChoices] = useState(0);
  const choose = useCallback((to: string) => {
    chosen.current = to;
    setChoices((n) => n + 1);
  }, []);
  const toggle = useRef<HTMLButtonElement>(null);
  const closePalette = useCallback(
    (went: string | null) => {
      setPalette(false);
      if (went !== null) choose(went);
      else if (opener.current instanceof HTMLElement) opener.current.focus();
    },
    [choose],
  );
  useEffect(() => {
    document.title = titleOf(hash);
    setMenu(false);
  }, [hash]);
  useEffect(() => {
    void choices;
    if (chosen.current === null || pageOfHash(chosen.current) !== pageOfHash(hash)) return;
    chosen.current = null;
    const heading = content.current?.querySelector("h1");
    if (!heading) return content.current?.focus();
    heading.tabIndex = -1;
    heading.focus();
  }, [hash, choices]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const field =
        e.target instanceof HTMLElement &&
        e.target.closest("input, textarea, select, [contenteditable='true']") !== null;
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (palette) closePalette(null);
        else openPalette();
      } else if (e.key === "Escape" && menu) {
        e.preventDefault();
        setMenu(false);
        toggle.current?.focus();
      } else if (e.key === "/" && !field && !palette) {
        e.preventDefault();
        openPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [palette, menu, openPalette, closePalette]);
  return (
    <div className="console">
      {/* The address is the page (a hash router), so the link moves the focus and never the address. */}
      <a
        className="skip"
        href={`#${CONTENT}`}
        onClick={(e) => {
          e.preventDefault();
          content.current?.focus();
        }}
      >
        Skip to the page
      </a>
      <aside className="sidebar" aria-label="Console" data-open={menu}>
        <div className="sidebar-inner">
          <div className="brand">
            <span className="brand-name">Engram</span>
            <span className="brand-sub">Govern console</span>
          </div>
          <button
            type="button"
            ref={toggle}
            className="menu-toggle"
            aria-expanded={menu}
            aria-controls="console-pages"
            onClick={() => setMenu((m) => !m)}
            data-testid="menu"
          >
            {menu ? "Close" : "Pages"}
          </button>
          <nav aria-label="Pages" id="console-pages">
            {SECTIONS.map((section) => (
              <div className="nav-section" key={section}>
                <div className="nav-heading">{section}</div>
                <ul>
                  {PAGES.filter((p) => p.section === section).map((p) => (
                    <li key={p.id}>
                      <a
                        href={p.hash}
                        data-testid={p.testid}
                        aria-current={current?.id === p.id ? "page" : undefined}
                        className={current?.id === p.id ? "active" : undefined}
                        onClick={() => {
                          // Beside the page the list stays in sight and keeps the focus; the
                          // menu goes, so the page it opened takes it.
                          if (menu) choose(p.hash);
                          setMenu(false);
                        }}
                      >
                        {p.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <button
            type="button"
            className="palette-open"
            onClick={openPalette}
            data-testid="palette-open"
          >
            Go to a page <kbd>Ctrl K</kbd>
          </button>
        </div>
      </aside>
      <div className="console-main">
        <header className="topbar">
          <nav aria-label="Breadcrumbs" className="crumbs" data-testid="breadcrumbs">
            <ol>
              {crumbsOf(hash).map((c, i, all) => (
                <li key={`${c.title}|${c.hash ?? ""}`} className="crumb">
                  {c.hash !== null && i < all.length - 1 ? (
                    <a href={c.hash}>{c.title}</a>
                  ) : (
                    <span aria-current={i === all.length - 1 ? "page" : undefined}>{c.title}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
          {onRefresh !== undefined && (
            <div className="topbar-live">
              <span
                className="fact"
                title={asOf === null ? undefined : exactTime(asOf)}
                data-testid="as-of"
              >
                <span className="fact-key">as of</span>{" "}
                {asOf === null ? "loading" : `${asOf.slice(11, 19)} UTC`}
              </span>
              <button
                type="button"
                className="quiet small"
                onClick={onRefresh}
                data-testid="refresh"
              >
                Refresh
              </button>
            </div>
          )}
          <div className="topbar-meta">
            <span
              className="fact"
              title="The server this console reads"
              data-testid="topbar-workspace"
            >
              <span className="fact-key">workspace</span>{" "}
              <span className="fact-value">{workspace}</span>
            </span>
            <span
              className="fact"
              title="The policy the workspace decides with"
              data-testid="topbar-policy"
            >
              <span className="fact-key">policy</span> {policy ?? "loading"}
            </span>
            {noninterference && (
              <span
                className="fact fact-warn"
                title="This server answers under responses.noninterference: a field that depends on what you may not read is not answered"
                data-testid="topbar-noninterference"
              >
                noninterference
              </span>
            )}
          </div>
          <div className="topbar-viewer">{viewerSlot}</div>
        </header>
        <main className="console-content" id={CONTENT} ref={content} tabIndex={-1}>
          {children}
        </main>
      </div>
      {palette && <Palette onClose={closePalette} />}
    </div>
  );
}

/** The command palette: a dialog with a search box over every page; Enter goes, Escape closes, and Tab stays inside. */
function Palette({ onClose }: { onClose: (went: string | null) => void }) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => matchesOf(query), [query]);
  useEffect(() => {
    input.current?.focus();
    // A press outside the dialog closes it, as Escape does, wherever the focus is.
    const outside = (e: MouseEvent) => {
      if (box.current !== null && e.target instanceof Node && !box.current.contains(e.target))
        onClose(null);
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose(null);
      } else if (e.key === "Tab") {
        // The search box is the dialog's one control: the focus stays in it.
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", keys);
    };
  }, [onClose]);
  useEffect(() => {
    list.current
      ?.querySelectorAll('[role="option"]')
      .item(at)
      ?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const go = (p: ConsolePage | undefined) => {
    if (p === undefined) return;
    window.location.hash = p.hash;
    onClose(p.hash);
  };
  return (
    <div className="palette-backdrop">
      <div
        ref={box}
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Go to a page"
        data-testid="palette"
      >
        <input
          ref={input}
          type="text"
          className="palette-input"
          role="combobox"
          aria-label="Go to a page"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={
            matches[at] === undefined ? undefined : `palette-${matches[at]?.id}`
          }
          placeholder="Go to a page"
          value={query}
          data-testid="palette-input"
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAt((a) => Math.max(0, Math.min(matches.length - 1, a + 1)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAt((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(matches[at]);
            }
          }}
        />
        <div
          id="palette-list"
          role="listbox"
          aria-label="Pages"
          className="palette-list"
          ref={list}
        >
          {matches.length === 0 && <p className="muted palette-none">No page matches.</p>}
          {matches.map((p, i) => (
            <div
              key={p.id}
              id={`palette-${p.id}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === at}
              className={i === at ? "palette-option selected" : "palette-option"}
              data-testid="palette-option"
              data-page={p.id}
              onMouseEnter={() => setAt(i)}
              onClick={() => go(p)}
              onKeyDown={(e) => {
                if (e.key === "Enter") go(p);
              }}
            >
              <span className="palette-title">{p.title}</span>
              <span className="palette-section">{p.section}</span>
              <span className="palette-summary">{p.summary}</span>
            </div>
          ))}
        </div>
        <p className="palette-help muted">
          <kbd>Up</kbd> <kbd>Down</kbd> to move, <kbd>Enter</kbd> to go, <kbd>Esc</kbd> to close
        </p>
      </div>
    </div>
  );
}
