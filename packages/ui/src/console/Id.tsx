// An id wherever a page names one (card GV24's polish): its first eight
// characters and its last twelve, on one line, so two ids of one page never
// look the same; the whole on hover and on focus, and by a copy button. The
// text of the element is the whole id, the middle only not drawn, so a
// selection, a search of the page and a screen reader have all of it. An id
// that is short, or is no UUID (person:dana), is drawn whole. Where the id is
// the subject, as on an item's page, it is written out instead.
import { useEffect, useRef, useState } from "react";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Short({ id }: { id: string }) {
  if (!UUID.test(id)) return <code>{id}</code>;
  return (
    <code className="id" title={id} data-exact={id}>
      {id.slice(0, 8)}
      <span className="id-rest">{id.slice(8, 24)}</span>
      {id.slice(24)}
    </code>
  );
}

export function Id({
  id,
  href,
  copy = true,
  linkTestid,
}: {
  id: string;
  /** Where the id leads, when it does. */
  href?: string;
  copy?: boolean;
  linkTestid?: string;
}) {
  const [said, setSaid] = useState("");
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (said === "") return;
    const t = setTimeout(() => setSaid(""), 2000);
    return () => clearTimeout(t);
  }, [said]);
  const take = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setSaid("Copied");
    } catch {
      // No clipboard on this page: the id is selected, for the person's own copy.
      if (text.current !== null) window.getSelection()?.selectAllChildren(text.current);
      setSaid("Selected: press Ctrl+C");
    }
  };
  return (
    <span className="id-set">
      <span ref={text}>
        {href === undefined ? (
          <Short id={id} />
        ) : (
          <a href={href} data-testid={linkTestid}>
            <Short id={id} />
          </a>
        )}
      </span>
      {copy && (
        <button
          type="button"
          className="copy"
          aria-label={`Copy ${id}`}
          data-testid="copy-id"
          onClick={(e) => {
            e.stopPropagation();
            void take();
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
            {said === "" ? (
              <path
                d="M4 4h6v6H4zM2 8V2h6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d="M2 6.5 5 9l5-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </button>
      )}
      {copy && (
        <span className="sr-only" role="status" data-testid="copy-said">
          {said}
        </span>
      )}
    </span>
  );
}
