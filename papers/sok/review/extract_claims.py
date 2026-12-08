"""List every sentence of the paper that cites a source, for claim-by-claim checking.

Writes review/claims.json: one record per (sentence, cited key), with the file and the sentence text.
Run from papers/sok:  python review/extract_claims.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
FILES = [
    "abstract",
    "intro",
    "model",
    "method",
    "threats",
    "controls",
    "evidence",
    "lifecycle",
    "practice",
    "agenda",
]


def sentences(text: str) -> list[str]:
    text = re.sub(r"(?<!\\)%.*", "", text)
    text = re.sub(r"\s+", " ", text)
    parts = re.split(r"(?<=[.!?}])\s+(?=[A-Z\\])", text)
    return [p.strip() for p in parts if p.strip()]


def main() -> None:
    out: list[dict[str, object]] = []
    n = 0
    for name in FILES:
        text = (HERE / "sec" / f"{name}.tex").read_text(encoding="utf-8")
        for sent in sentences(text):
            keys: list[str] = []
            for group in re.findall(r"\\cite\{([^}]*)\}", sent):
                keys += [k.strip() for k in group.split(",")]
            if not keys:
                continue
            n += 1
            out.append(
                {"n": n, "file": f"sec/{name}.tex", "keys": sorted(set(keys)), "sentence": sent}
            )
    for name in ("controls-table", "cross-table", "told-table"):
        for line in (HERE / "generated" / f"{name}.tex").read_text(encoding="utf-8").splitlines():
            keys = re.findall(r"\\cite\{([^}]*)\}", line)
            if keys:
                n += 1
                out.append(
                    {"n": n, "file": f"generated/{name}.tex", "keys": keys, "sentence": line}
                )
    (HERE / "review").mkdir(exist_ok=True)
    (HERE / "review" / (sys.argv[1] if len(sys.argv) > 1 else "claims.json")).write_text(
        json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    by_key: dict[str, int] = {}
    for rec in out:
        for k in rec["keys"]:  # type: ignore[union-attr]
            by_key[k] = by_key.get(k, 0) + 1
    print(len(out), "citing sentences;", len(by_key), "keys")


if __name__ == "__main__":
    main()
