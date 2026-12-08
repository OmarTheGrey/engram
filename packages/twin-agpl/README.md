# @engram/twin-agpl

This package is licensed under the GNU Affero General Public License, version 3 (AGPL-3.0-only), not under the repository's Apache-2.0. It holds code ported from AGPL-3.0 projects for the Twin. ADR 0064 keeps such code in a package of its own, so the rest of the tree stays easy to tell apart.

What it holds:

- `src/index.ts`: the extraction rules of Honcho's deriver (plastic-labs/honcho, `src/deriver/prompts.py` at commit `5a6e523534e884b0b1535f423f06d91d31561750`). Messages are numbered and tagged with who wrote them. Facts are taken only from the target person's messages, and each fact lists the indices of the messages it rests on. An answer to a proposal counts as assent, and a bare acknowledgement does not. It was adapted to card TW25's candidates (types, spans, verbatim quotes), and its header says what changed.

Who loads it: only `packages/runner/src/extract.ts`, and only when an extraction config sets `"prompt": "honcho-agpl"` (card TW25). No served surface loads it. The AGPL's network clause, section 13, applies to whatever serves this code: a surface that ever loads it must offer its users the source.

The licence's full text is in `LICENSE` beside this file, the canonical text of <https://www.gnu.org/licenses/agpl-3.0.txt> (sha256 `0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0`). `NOTICE` at the root names the source and the licence, and `docs/absorbed.md` registers the port.
