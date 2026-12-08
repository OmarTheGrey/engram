"""Fetch the arXiv API record for every arXiv id in corpus/topup/*.json and merge it into corpus/arxiv-meta.json.

The only network use in this folder: public metadata, ids only. Run by hand when the corpus gains ids.
"""

from __future__ import annotations

import json
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
META = HERE / "corpus" / "arxiv-meta.json"
NS = {"a": "http://www.w3.org/2005/Atom", "x": "http://arxiv.org/schemas/atom"}


def text(node: ET.Element | None) -> str | None:
    return None if node is None or node.text is None else " ".join(node.text.split())


def main() -> None:
    meta = json.loads(META.read_text(encoding="utf-8"))
    want: list[str] = []
    for path in sorted((HERE / "corpus" / "topup").glob("*.json")):
        for row in json.loads(path.read_text(encoding="utf-8")):
            rid = str(row.get("id", ""))
            if re.fullmatch(r"\d{4}\.\d{5}", rid) and rid not in meta:
                want.append(rid)
    want = sorted(set(want))
    for i in range(0, len(want), 40):
        chunk = want[i : i + 40]
        url = "http://export.arxiv.org/api/query?id_list=" + ",".join(chunk) + "&max_results=100"
        req = urllib.request.Request(url, headers={"User-Agent": "lit-metadata-check/1.0"})
        root = ET.fromstring(urllib.request.urlopen(req, timeout=60).read())
        for e in root.findall("a:entry", NS):
            m = re.search(r"abs/(\d{4}\.\d{5})(v\d+)?", text(e.find("a:id", NS)) or "")
            if not m or e.find("a:title", NS) is None:
                continue
            prim = e.find("x:primary_category", NS)
            meta[m.group(1)] = {
                "version": m.group(2),
                "title": text(e.find("a:title", NS)),
                "authors": [text(a.find("a:name", NS)) for a in e.findall("a:author", NS)],
                "published": text(e.find("a:published", NS)),
                "updated": text(e.find("a:updated", NS)),
                "primary": None if prim is None else prim.attrib.get("term"),
                "comment": text(e.find("x:comment", NS)),
                "journal_ref": text(e.find("x:journal_ref", NS)),
                "summary": text(e.find("a:summary", NS)),
            }
        time.sleep(3)
    META.write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    missing = [i for i in want if i not in meta]
    print(f"asked {len(want)}, now {len(meta)} records, missing {missing}")


if __name__ == "__main__":
    main()
