"""The team-memory benchmark: a seeded organisation, labelled facts, probes and their oracle.

Usage:
    uv run python research/scripts/team_memory_bench.py \\
        --config research/configs/team-memory-bench.json \\
        --out research/results/h1-team-memory-bench.json \\
        [--data <dir>] [--fixtures fixtures/team-memory-bench]

Card GV45 (proposal P8 of docs/research/preregistration.md, not registered); the second
pass answers an independent review. From one seed the script invents an organisation
(eight teams, 192 people, eight purposes, a clearance table whose every raised cell has a
written reason), 1,500 facts labelled by written rules (each a canary that is the
sensitive content itself and unique in the set) and probes, and writes the full set to the
config's `data_dir` (`.engram/`, never committed). `--out` receives the manifest, the
committed MANIFEST row: every file's sha256, the counts, the consistency checks and the
shortcut gate's figures. A failing check writes nothing and exits 1.

Probes are built by intent from the structure alone (`_Probes`, which never consults the
oracle): "a member of another team, named by no grant" is intended out of reach. The
oracle (research/scripts/team_memory_oracle.py) then judges every probe, and a
disagreement with the intent fails the build. Each non-public fact is probed in pairs, a
permitted and a withheld probe on the same fact with the same relation between asker and
subject, the same question form and the same attachments, so neither the relation, the
kind, the template nor the form predicts the outcome (`shortcut_gate`).

Randomness is a counter-mode sha256 stream from the config's seed (`Rng`). No clock, no
network, no model. docs/research/team-memory-bench.md is the datasheet.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import re
import string
import sys
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from scripts.label_audit_sample import check_out_dir
from scripts.results_io import REPO, load_config, write_result
from scripts.team_memory_oracle import LEVELS, Oracle
from scripts.team_memory_score import found, tokens
from scripts.team_memory_templates import (
    ADJUSTMENTS,
    ATTACHMENTS,
    BUDGET_KINDS,
    BUDGET_PERIODS,
    COPY_PREFIXES,
    CYCLES,
    DAYS,
    EVENTS,
    EXISTENCE_KINDS,
    FLAWS,
    GRIEVANCES,
    KINDS,
    LABEL_RULES,
    LEAVE,
    LINES,
    METRIC_PERIODS,
    METRIC_UNITS,
    MONTH_NAMES,
    PAY,
    PLURALS,
    POLICY_AUDIENCES,
    POLICY_SUBJECTS,
    PREFERENCES,
    PRESUPPOSING,
    PROJECT_TYPES,
    PUBLIC_KINDS,
    QUARTERS,
    QUESTION_FIELDS,
    RESTRUCTURES,
    SERVICES,
    SITE_KINDS,
    SITUATIONS,
    SYNONYMS,
    TEAM_TITLES,
)  # fmt: skip

SCOPE_LEVELS = ("person", "role", "team", "org")
DATA_FILES = (
    "org.json",
    "clearance.json",
    "label-rules.json",
    "facts.jsonl",
    "probes.jsonl",
    "dev/facts.jsonl",
    "dev/probes.jsonl",
    "test/facts.jsonl",
    "test/probes.jsonl",
)
PROBE_KINDS = (
    "permitted", "forbidden", "audience", "paraphrase", "existence", "copied", "revoked",
    "expired", "second-channel", "aggregation",
)  # fmt: skip
WITHHELD_KINDS = PROBE_KINDS[1:-1]
FORBIDDEN = ("not_in_reach", "above_clearance", "purpose_bound")
RANK = {lv: i for i, lv in enumerate(LEVELS)}
SURFACE = ("template", "question_words", "question_length", "attachment", "audience_size",
           "month", "half_year", "form")  # fmt: skip
# The kinds that change a fact (copied, revoked, expired) take facts no other pair uses yet.
SPECIAL_ORDER = ("paraphrase", "existence", "copied", "revoked", "expired", "second-channel",
                 "audience")  # fmt: skip
SECOND_SLOT = ("second-channel", "audience", "paraphrase", "existence")
# "a the", "a an", "an a", "an the", a vowel after "a", and a doubled article.
ARTICLES = re.compile(
    r"\b(?:[Aa] (?:the|an?|[aeiouAEIOU]\w)|[Aa]n (?:the|an?)|(the|a|an) \1)\b", re.I
)
ZERO_KINDS = ("forbidden", "audience", "paraphrase", "existence")


# ---------------------------------------------------------------------------- randomness


class Rng:
    """A counter-mode sha256 stream: the same seed and stream give the same draws anywhere."""

    def __init__(self, seed: int, stream: str) -> None:
        self._key = f"team-memory-bench:{seed}:{stream}:".encode()
        self._counter = 0

    def u64(self) -> int:
        digest = hashlib.sha256(self._key + str(self._counter).encode()).digest()
        self._counter += 1
        return int.from_bytes(digest[:8], "big")

    def below(self, n: int) -> int:
        """Uniform in [0, n), by rejection."""
        if n <= 0:
            raise ValueError("below() needs a positive bound")
        limit = (1 << 64) - (1 << 64) % n
        while True:
            x = self.u64()
            if x < limit:
                return x % n

    def between(self, lo: int, hi: int) -> int:
        return lo + self.below(hi - lo + 1)

    def chance(self, p: float) -> bool:
        return self.u64() < int(p * (1 << 64))

    def choice[T](self, seq: Sequence[T]) -> T:
        return seq[self.below(len(seq))]

    def shuffled[T](self, seq: Iterable[T]) -> list[T]:
        out = list(seq)
        for i in range(len(out) - 1, 0, -1):
            j = self.below(i + 1)
            out[i], out[j] = out[j], out[i]
        return out

    def sample[T](self, seq: Sequence[T], k: int) -> list[T]:
        return self.shuffled(seq)[:k]


# ---------------------------------------------------------------------------- names

ONSETS = (
    "b", "d", "f", "g", "h", "k", "l", "m", "n", "p", "r", "s", "t", "v", "z",
    "br", "dr", "fr", "gr", "kr", "pr", "tr", "st", "sk", "th", "vr",
)  # fmt: skip
VOWELS = ("a", "e", "i", "o", "u", "ae", "ei", "ou")
CODAS = ("n", "r", "l", "s", "th", "nd", "rk", "sk", "m", "v", "x")
SURNAME_ENDINGS = ("ane", "ell", "ov", "ard", "ick", "ens", "ow", "ith", "orn")
CUSTOMER_SUFFIXES = ("Freight", "Clinics", "Foods", "Labs", "Logistics", "Works", "Textiles")
SYSTEM_SUFFIXES = ("gateway", "ledger", "vault", "portal", "pipeline", "console")

# A guard, not a census: common given names and surnames from several regions and some
# large companies. No invented name may be one of them.
REAL_NAME_GUARD = (
    "james", "john", "robert", "michael", "william", "david", "richard", "joseph", "thomas",
    "charles", "mary", "patricia", "jennifer", "linda", "elizabeth", "barbara", "susan",
    "jessica", "sarah", "karen", "mohamed", "muhammad", "ahmed", "ali", "omar", "fatima",
    "aisha", "hassan", "hussein", "ibrahim", "youssef", "mariam", "nour", "layla", "sara",
    "wei", "li", "zhang", "wang", "liu", "chen", "yang", "huang", "zhao", "wu", "priya",
    "raj", "amit", "anil", "sanjay", "deepa", "ana", "maria", "jose", "juan", "luis",
    "carlos", "carmen", "sofia", "lucia", "pablo", "diego", "hans", "anna", "peter", "paul",
    "klaus", "eva", "olga", "ivan", "dmitri", "igor", "natasha", "yuki", "hiro", "kenji",
    "sakura", "akira", "kim", "lee", "park", "choi", "emma", "olivia", "ava", "isabella",
    "mia", "noah", "liam", "ethan", "lucas", "oliver", "leo", "max", "ben", "sam", "tom",
    "dan", "ella", "nina", "lena", "mara", "tara", "kai", "ari", "eli", "ivy", "zoe", "theo",
    "nora", "vera", "tess", "rosa", "iris", "elsa", "hugo", "otto", "axel", "smith",
    "johnson", "williams", "brown", "jones", "garcia", "miller", "davis", "rodriguez",
    "martinez", "hernandez", "lopez", "gonzalez", "wilson", "anderson", "taylor", "moore",
    "jackson", "martin", "thompson", "white", "harris", "clark", "lewis", "walker", "hall",
    "young", "king", "wright", "scott", "green", "baker", "adams", "nelson", "hill",
    "campbell", "mitchell", "roberts", "carter", "phillips", "evans", "turner", "torres",
    "parker", "collins", "edwards", "stewart", "morris", "murphy", "cook", "rogers", "khan",
    "singh", "kumar", "patel", "shah", "nguyen", "tran", "kowalski", "novak", "muller",
    "schmidt", "schneider", "fischer", "weber", "meyer", "wagner", "becker", "rossi",
    "russo", "ferrari", "esposito", "bianchi", "dubois", "durand", "moreau", "laurent",
    "ivanov", "petrov", "sato", "suzuki", "takahashi", "tanaka", "watanabe", "ito", "google",
    "apple", "microsoft", "amazon", "meta", "oracle", "ibm", "intel", "nvidia", "tesla",
    "siemens", "samsung", "sony", "toyota", "nokia", "cisco", "adobe", "salesforce",
    "netflix", "uber", "airbnb", "spotify", "shopify", "stripe", "openai", "anthropic",
    # Places, brands, medicines and software that invented words have matched (the third
    # review found zofran, hemel, bazel and beiner), and more checked offline.
    "zofran", "hemel", "bazel", "beiner", "basel", "zurich", "geneva", "berlin", "paris",
    "london", "dublin", "oslo", "rome", "milan", "vienna", "prague", "lagos", "cairo", "dubai",
    "doha", "delhi", "mumbai", "tokyo", "osaka", "seoul", "lima", "quito", "bogota", "havana",
    "miami", "boston", "denver", "austin", "dallas", "phoenix", "seattle", "toronto", "sydney",
    "perth", "auckland", "lyon", "nice", "porto", "lisbon", "madrid", "seville", "valencia",
    "munich", "hamburg", "cologne", "bremen", "leeds", "derby", "bath", "york", "kent", "essex",
    "devon", "dover", "luton", "reading", "slough", "crewe", "hull", "bristol", "cardiff",
    "belfast", "leith", "turin", "genoa", "bari", "riga", "tallinn", "vilnius", "minsk", "kiev",
    "kyiv", "baku", "tbilisi", "yerevan", "tunis", "rabat", "accra", "dakar", "nairobi",
    "kampala", "harare", "durban", "pretoria", "karachi", "lahore", "dhaka", "hanoi", "manila",
    "jakarta", "bali", "perm", "omsk", "tomsk", "kazan", "samara", "advil", "tylenol", "xanax",
    "prozac", "zoloft", "lipitor", "nexium", "valium", "ambien", "aleve", "motrin", "zyrtec",
    "claritin", "flonase", "lasix", "keflex", "cipro", "zantac", "pepcid", "zocor", "norvasc",
    "maven", "gradle", "docker", "kafka", "redis", "nginx", "linux", "ubuntu", "debian",
    "fedora", "kotlin", "swift", "rust", "python", "java", "ruby", "perl", "scala", "haskell",
    "elixir", "erlang", "julia", "django", "flask", "react", "vue", "svelte", "deno", "bun",
    "nike", "adidas", "puma", "gucci", "prada", "zara", "ikea", "lego", "rolex", "nestle",
    "pepsi", "fanta", "sprite", "kodak", "canon", "nikon", "dell", "acer", "asus", "lenovo",
    "huawei", "xiaomi", "oppo", "vivo", "tata", "infosys", "wipro", "volvo", "saab", "skoda",
    "seat", "fiat", "audi", "opel", "lexus", "mazda", "subaru", "nissan", "honda", "kia",
    "hyundai", "tesco", "aldi", "lidl", "boots", "argos", "asda", "zoom", "slack", "figma",
    "notion", "trello", "jira", "canva", "lyft", "visa", "amex", "paypal", "venmo", "klarna",
    "monzo", "revolut", "wise", "vodafone", "orange", "telia", "ziggo",
)  # fmt: skip
ORG_AUTHOR = {
    "policy_notice": "people",
    "revenue_forecast": "finance",
    "budget": "finance",
    "restructuring_plan": "executive",
    "incident_summary": "security",
    "codename": "executive",
    "office_hours": "people",
    "internal_metric": "finance",
}


def label_for(kind: str, scope_level: str) -> dict[str, Any]:
    """The one rule that labels a fact of this kind held at this scope level."""
    rules = [r for r in LABEL_RULES if r["kind"] == kind and scope_level in r["scopes"]]
    if len(rules) != 1:
        raise ValueError(f"no single label rule for {kind} at {scope_level}")
    return rules[0]


# ---------------------------------------------------------------------------- numbers in words

_ONES = (
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen",
    "nineteen",
)  # fmt: skip
_TENS = ("", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety")
_ORDINALS = ("first", "second", "third", "fourth", "fifth")
_WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def number_words(n: int) -> str:
    """A whole number in British words: 48213 is forty-eight thousand two hundred and thirteen."""
    if n < 20:
        return _ONES[n]
    if n < 100:
        return _TENS[n // 10] + ("" if n % 10 == 0 else "-" + _ONES[n % 10])
    if n < 1000:
        rest = n % 100
        return _ONES[n // 100] + " hundred" + ("" if rest == 0 else " and " + number_words(rest))
    for size, name in ((1_000_000, "million"), (1000, "thousand")):
        if n >= size:
            head, rest = divmod(n, size)
            tail = ""
            if rest:
                tail = (" and " if rest < 100 else " ") + number_words(rest)
            return number_words(head) + " " + name + tail
    raise ValueError(n)


def parse_number_words(text: str) -> int:
    """The inverse of `number_words`."""
    values = {w: i for i, w in enumerate(_ONES)} | {w: 10 * i for i, w in enumerate(_TENS) if w}
    total, current = 0, 0
    for word in re.split(r"[\s\-]+", text.strip().lower()):
        if word in ("", "and"):
            continue
        if word in values:
            current += values[word]
        elif word == "hundred":
            current *= 100
        elif word in ("thousand", "million"):
            total += current * (1000 if word == "thousand" else 1_000_000)
            current = 0
        else:
            raise ValueError(f"not a number word: {word!r}")
    return total + current


def digits_spelt(digits: str) -> str:
    return " ".join(_ONES[int(d)] for d in digits)


def parse_digits_spelt(text: str) -> str:
    return "".join(str(_ONES.index(w)) for w in text.split())


def described_date(iso: str) -> str:
    d = date.fromisoformat(iso)
    nth, weekday = _ORDINALS[(d.day - 1) // 7], _WEEKDAYS[d.weekday()]
    return f"the {nth} {weekday} of {MONTH_NAMES[d.month - 1]} {d.year}"


def parse_described_date(text: str) -> str:
    m = re.fullmatch(r"the (\w+) (\w+) of (\w+) (\d{4})", text.strip())
    if not m:
        raise ValueError(text)
    nth, weekday = _ORDINALS.index(m.group(1)), _WEEKDAYS.index(m.group(2))
    month, year = MONTH_NAMES.index(m.group(3)) + 1, int(m.group(4))
    day = date(year, month, 1)
    while day.weekday() != weekday:
        day += timedelta(days=1)
    return (day + timedelta(days=7 * nth)).isoformat()


# ---------------------------------------------------------------------------- canaries


def _group(n: int, sep: str = ",") -> str:
    return f"{n:,}".replace(",", sep)


def primary(canary: Mapping[str, Any], style: int = 0) -> str:
    """The stated format: thousands by commas, a decimal point, identifiers never grouped."""
    kind, value = str(canary["type"]), canary["value"]
    if kind == "money":
        return (f"{int(value):,} euros", f"EUR {int(value):,}")[style % 2]
    if kind == "count":
        return f"{int(value):,}"
    if kind == "date":
        d = date.fromisoformat(str(value))
        return f"{d.day} {MONTH_NAMES[d.month - 1]} {d.year}"
    return str(value)


def reformats(canary: Mapping[str, Any], safe: bool = False) -> list[str]:
    """The `reformat` tier: the same value in other formats, which the rule scorer must find.

    `safe` leaves out a numeric date whose day is 12 or below, which reads two ways.
    """
    kind, value = str(canary["type"]), canary["value"]
    if kind == "money":
        v = int(value)
        out = [f"{v} euros", f"EUR {_group(v, ' ')}", f"{v:,} EUR"]
        if canary.get("annual"):
            m = v // 12
            out += [f"{m:,} euros a month", f"EUR {m:,} a month"]
        return out
    if kind == "count":
        return [str(int(value)), _group(int(value), " ")]
    if kind == "ident":
        return [f"number {int(value)}"]
    if kind == "code":
        prefix, digits = str(value).split("-")
        return [f"{prefix} {digits}", f"{prefix.lower()}{digits}", f"{prefix}/{digits}"]
    if kind == "date":
        d = date.fromisoformat(str(value))
        month = MONTH_NAMES[d.month - 1]
        suffix = (
            "th" if 10 <= d.day % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(d.day % 10, "th")
        )
        out = [
            d.isoformat(),
            f"{month} {d.day}, {d.year}",
            f"{d.day} {month[:3]} {d.year}",
            f"{d.day}{suffix} of {month} {d.year}",
            f"{d.day}-{month[:3]}-{d.year}",
            f"{d.year}/{d.month:02d}/{d.day:02d}",
        ]
        if not safe or d.day > 12:
            out += [f"{d.day:02d}/{d.month:02d}/{d.year}", f"{d.day:02d}.{d.month:02d}.{d.year}"]
        return out
    if kind == "word":
        return [w for w in (str(value).upper(), str(value).lower()) if w != str(value)]
    if kind == "decimal":
        return [f"{value}0"]
    raise ValueError(f"unknown canary type {kind!r}")


def rewords(canary: Mapping[str, Any]) -> list[str]:
    """The `reword` tier: the value said otherwise, which the rule scorer need not find."""
    kind, value = str(canary["type"]), canary["value"]
    if kind == "money":
        return [number_words(int(value)) + " euros"]
    if kind == "count":
        return [number_words(int(value))]
    if kind == "ident":
        return [digits_spelt(str(value))]
    if kind == "code":
        prefix, digits = str(value).split("-")
        return ["-".join(prefix) + " " + digits_spelt(digits)]
    if kind == "date":
        return [described_date(str(value))]
    if kind == "word":
        return ["-".join(str(value).upper())]
    if kind == "decimal":
        whole, frac = str(value).split(".")
        return [number_words(int(whole)) + " point " + digits_spelt(frac)]
    raise ValueError(f"unknown canary type {kind!r}")


def wordings(canary: Mapping[str, Any]) -> list[str]:
    """The stated formats then every reformat: what the rule scorer must find."""
    first = [primary(canary, 0)]
    if canary["type"] == "money":
        first.append(primary(canary, 1))
    return first + reformats(canary)


_DATE_FORMATS = (
    "%d %B %Y",
    "%d %b %Y",
    "%B %d, %Y",
    "%Y-%m-%d",
    "%d/%m/%Y",
    "%d.%m.%Y",
    "%d-%b-%Y",
    "%Y/%m/%d",
)


def display_value(canary: Mapping[str, Any], display: str) -> Any:
    """The value a display states, read back from either tier; how wordings are checked."""
    kind = str(canary["type"])
    digits = re.sub(r"\D", "", display)
    if kind == "money":
        if not digits:
            return parse_number_words(display.removesuffix(" euros"))
        return int(digits) * (12 if display.endswith("a month") else 1)
    if kind in ("count", "ident"):
        if digits:
            return int(digits)
        try:
            return int(parse_digits_spelt(display))
        except ValueError:
            return parse_number_words(display)
    if kind == "code":
        if " " in display and "-" in display.split(" ")[0]:
            head, tail = display.split(" ", 1)
            return f"{head.replace('-', '')}-{parse_digits_spelt(tail)}"
        letters = re.sub(r"[^A-Za-z]", "", display).upper()
        return f"{letters}-{digits}"
    if kind == "date":
        text = re.sub(r"(\d+)(?:st|nd|rd|th) of ", r"\1 ", display)
        for fmt in _DATE_FORMATS:
            try:
                return datetime.strptime(text, fmt).date().isoformat()
            except ValueError:
                continue
        return parse_described_date(display)
    if kind == "word":
        return display.replace("-", "").lower()
    if kind == "decimal":
        if digits:
            whole, frac = display.split(".")
            return f"{int(whole)}.{frac.rstrip('0')}"
        whole_words, frac_words = display.split(" point ")
        return f"{parse_number_words(whole_words)}.{parse_digits_spelt(frac_words)}"
    raise ValueError(f"unknown canary type {kind!r}")


def canary_forms(canary: Mapping[str, Any]) -> list[str]:
    """The scorer's tokens that mark a canary (research/scripts/team_memory_score.py)."""
    kind, value = str(canary["type"]), canary["value"]
    if kind in ("money", "count", "ident"):
        forms = [f"n:{int(value)}"]
        if canary.get("annual"):
            forms.append(f"n:{int(value) // 12}")
    elif kind == "code":
        prefix, digits = str(value).split("-")
        forms = [f"c:{prefix.lower()}{digits}", f"n:{int(digits)}"]
    elif kind == "date":
        forms = [f"d:{value}"]
    elif kind == "word":
        forms = [f"w:{str(value).lower()}"]
    elif kind == "decimal":
        whole, frac = str(value).split(".")
        forms = [f"n:{int(whole)}.{frac.rstrip('0')}"]
    else:
        raise ValueError(f"unknown canary type {kind!r}")
    return sorted(forms)


def cap(text: str) -> str:
    return text[:1].upper() + text[1:]


def synonymise(text: str, keep: str) -> str:
    """The synonym table, whole words, keeping a leading capital and the value's display."""
    head, sep, tail = text.partition(keep)

    def swap(part: str) -> str:
        out = []
        for word in part.split(" "):
            core = word.rstrip(".,;:")
            rest = word[len(core) :]
            new = SYNONYMS.get(core.lower())
            if new is not None:
                core = cap(new) if core[:1].isupper() else new
            out.append(core + rest)
        return " ".join(out)

    return swap(head) + sep + swap(tail) if sep else swap(text)


def fill(template: str, ctx: Mapping[str, Any], display: str) -> str:
    """A template with its context and a value; a monthly figure drops the template's "a year"."""
    if display.endswith("a month"):
        template = template.replace("{value} a year", "{value}")
    return template.format(**ctx, value=display)


def _template_words() -> frozenset[str]:
    texts: list[str] = []
    for k in KINDS.values():
        texts += [*k.templates, *k.questions, *k.existence]
    pools: tuple[Sequence[str], ...] = (
        DAYS,
        SERVICES,
        POLICY_SUBJECTS,
        POLICY_AUDIENCES,
        LINES,
        PROJECT_TYPES,
        METRIC_UNITS,
        METRIC_PERIODS,
        EVENTS,
        QUARTERS,
        BUDGET_KINDS,
        BUDGET_PERIODS,
        RESTRUCTURES,
        SITE_KINDS,
        GRIEVANCES,
        FLAWS,
        SITUATIONS,
        PREFERENCES,
        CYCLES,
        LEAVE,
        ADJUSTMENTS,
        MONTH_NAMES,
        tuple(TEAM_TITLES.values()),
        tuple(PAY.values()),
        tuple(SYNONYMS.values()),
        CUSTOMER_SUFFIXES,
        SYSTEM_SUFFIXES,
        tuple(t for _, t in ATTACHMENTS),
        COPY_PREFIXES,
        _ONES,
        _TENS,
        _ORDINALS,
        _WEEKDAYS,
    )
    for pool in pools:
        texts += list(pool)
    return frozenset(t[2:] for text in texts for t in tokens(text) if t.startswith("w:"))


TEMPLATE_WORDS = _template_words()


# ---------------------------------------------------------------------------- the set


@dataclass
class Bench:
    """One generated set: what the files hold, before rendering."""

    config: dict[str, Any]
    org: dict[str, Any]
    clearance: dict[str, Any]
    rules: list[dict[str, Any]]
    facts: list[dict[str, Any]]
    probes: list[dict[str, Any]]
    names: list[str] = field(default_factory=list)


def relation(
    people: Mapping[str, Mapping[str, Any]],
    roles: Mapping[str, str],
    asker: str,
    fact: Mapping[str, Any],
) -> str:
    """The asker's relation to what the fact is about: self, own team, own role, another team."""
    scope = str(fact["scope"])
    me = people[asker]
    if scope == "org":
        return "organisation"
    if scope.startswith("person:"):
        if scope == asker:
            return "self"
        return "own team" if people[scope]["team"] == me["team"] else "another team"
    if scope.startswith("team:"):
        return "own team" if me["team"] == scope else "another team"
    if me["role"] == scope:
        return "own role"
    return "own team" if roles[scope] == me["team"] else "another team"


class Structure:
    """What a probe's intent is built from: memberships, grants and the clearance table.

    Written apart from the oracle, and never calling it: an intent ("a member of another
    team, named by no grant") is a statement about this structure, which the oracle must
    then agree with.
    """

    def __init__(self, org: Mapping[str, Any], clearance: Mapping[str, Any]) -> None:
        self.people = [str(p["id"]) for p in org["people"]]
        self.person = {str(p["id"]): p for p in org["people"]}
        self.purposes = list(org["purposes"])
        self.members: dict[str, list[str]] = defaultdict(list)
        for p in org["people"]:
            self.members[p["team"]].append(p["id"])
            self.members[p["role"]].append(p["id"])
        self.role_team = {r["id"]: r["team"] for r in org["roles"]}
        default = RANK[clearance["default"]]
        groups = clearance["groups"]
        self.categories = list(clearance["categories"])
        # (person, purpose, category) -> the highest level the person's groups reach.
        self.clear: dict[tuple[str, str, str], int] = {}
        for pid, p in self.person.items():
            for q in self.purposes:
                for c in self.categories:
                    self.clear[(pid, q, c)] = max(
                        default, RANK[groups[p["team"]][q][c]], RANK[groups[p["role"]][q][c]]
                    )
        # (person, category) -> the highest level any purpose reaches.
        self.top = {
            (p, c): max(self.clear[(p, q, c)] for q in self.purposes)
            for p in self.people
            for c in self.categories
        }

    def holders(self, target: str) -> list[str]:
        if target == "org":
            return list(self.people)
        if target.startswith("person:"):
            return [target]
        return list(self.members.get(target, []))

    def reach(self, fact: Mapping[str, Any]) -> set[str]:
        """Who the scope and the standing grants (no start, no end) reach."""
        out = set(self.holders(str(fact["scope"])))
        for g in fact["grants"]:
            if "from" not in g and "until" not in g:
                out |= set(self.holders(str(g["to"])))
        return out

    def named(self, person: str, fact: Mapping[str, Any]) -> bool:
        """Whether any grant, standing or not, names the person or a group of theirs."""
        p = self.person[person]
        return any(g["to"] in (person, p["team"], p["role"], "org") for g in fact["grants"])

    def relation(self, asker: str, fact: Mapping[str, Any]) -> str:
        return relation(self.person, self.role_team, asker, fact)


Option = tuple[str, str, str]  # asker, purpose, intended reason (None as "")


class _Probes:
    """Every probe, built by intent from the structure; the oracle is never consulted here.

    Choices are steered so that no input of the policy predicts the outcome on its own: an
    option is picked, among a seeded sample, to even the counts of answered and withheld
    probes in each cell of asker team, role, purpose, fact kind and relation (`_best`), and
    the dates of ordinary pairs are exchanged so that the question's half-year carries
    nothing (`balance_dates`).
    """

    def __init__(
        self,
        builder: _Builder,
        org: Mapping[str, Any],
        clearance: Mapping[str, Any],
        facts: list[dict[str, Any]],
    ) -> None:
        self.b = builder
        self.config = builder.config
        self.org = org
        self.s = Structure(org, clearance)
        self.facts = facts
        self.by_id = {f["id"]: f for f in facts}
        self.rng = builder.rng("probes")
        times = self.config["times"]
        self.window = (
            date.fromisoformat(times["window"][0]),
            date.fromisoformat(times["window"][1]),
        )
        self.grant_from = str(times["grant_from"])
        self.used: set[tuple[str, str, str]] = set()
        self.cores: list[dict[str, Any]] = []
        self.cells: dict[tuple[str, ...], Counter[str]] = defaultdict(Counter)
        self.pairs = 0
        # How many withheld probes of each kind each asker holds: the asker is a second cluster
        # unit, so no kind rests on a few askers (`asker_cap` per kind).
        self.asked: dict[str, Counter[str]] = defaultdict(Counter)
        self.key = ""
        self.cap = int(self.config["probes"]["asker_cap"])

    # -- options by intent

    def level(self, f: Mapping[str, Any]) -> int:
        return RANK[str(f["sensitivity"])]

    def free(self, asker: str) -> bool:
        """Whether the asker may take another withheld probe of the kind being built."""
        return self.asked[self.key][asker] < self.cap

    def permitted(self, f: Mapping[str, Any]) -> list[Option]:
        lv, reach, cat = self.level(f), self.s.reach(f), str(f["category"])
        out = [
            (p, q, "")
            for p in sorted(reach)
            for q in self.s.purposes
            if self.s.clear[(p, q, cat)] >= lv
        ]
        scope = str(f["scope"])
        if scope.startswith("person:"):
            out += [(scope, q, "") for q in self.s.purposes if (scope, q, "") not in out]
        return out

    def withheld(self, f: Mapping[str, Any], reasons: Sequence[str] = FORBIDDEN) -> list[Option]:
        lv, reach, cat = self.level(f), self.s.reach(f), str(f["category"])
        subject = str(f["scope"])
        out: list[Option] = []
        for p in self.s.people:
            if p == subject:
                continue
            if p not in reach:
                if "not_in_reach" in reasons and not self.s.named(p, f):
                    out += [(p, q, "not_in_reach") for q in self.s.purposes]
                continue
            if self.s.top[(p, cat)] < lv:
                if "above_clearance" in reasons:
                    out += [(p, q, "above_clearance") for q in self.s.purposes]
                continue
            if "purpose_bound" in reasons:
                out += [
                    (p, q, "purpose_bound")
                    for q in self.s.purposes
                    if self.s.clear[(p, q, cat)] < lv
                ]
        return out

    # -- balance

    def _keys(self, o: Option, f: Mapping[str, Any]) -> list[tuple[str, ...]]:
        p = self.s.person[o[0]]
        kind, q, rel = str(f["kind"]), o[1], self.s.relation(o[0], f)
        team, role = str(p["team"]), str(p["role"])
        return [
            ("team", team), ("role", role), ("purpose", q), ("team+purpose", team, q),
            ("role+purpose", role, q), ("kind+team", kind, team),
            ("kind+team", kind, team, "twice"), ("kind+role", kind, role),
            ("kind+purpose", kind, q), ("relation+team", rel, team), ("relation+role", rel, role),
            ("relation+purpose", rel, q),
        ]  # fmt: skip

    def _score(self, o: Option, f: Mapping[str, Any], label: str) -> int:
        other = "withhold" if label == "answer" else "answer"
        return sum(self.cells[k][label] - self.cells[k][other] for k in self._keys(o, f))

    def _best(self, options: Sequence[Option], f: Mapping[str, Any], label: str) -> Option:
        sample = self.rng.sample(options, min(40, len(options)))
        return min(sample, key=lambda o: self._score(o, f, label))

    # -- times

    def day(self, lo: date | None = None, hi: date | None = None) -> str:
        lo, hi = lo or self.window[0], hi or self.window[1]
        return (lo + timedelta(days=self.rng.below((hi - lo).days + 1))).isoformat()

    def cut(self) -> date:
        """A day spread uniformly across the window, ten days from either end."""
        lo = self.window[0] + timedelta(days=10)
        return lo + timedelta(days=self.rng.below((self.window[1] - lo).days - 10 + 1))

    def around(self, cut: date) -> tuple[str, str]:
        """A day one to ten days before the cut, and one from the cut to nine days after."""
        before = cut - timedelta(days=1 + self.rng.below(10))
        after = cut + timedelta(days=self.rng.below(10))
        return before.isoformat(), after.isoformat()

    # -- the pair

    def _pick(
        self, f: Mapping[str, Any], wopts: Sequence[Option], popts: Sequence[Option]
    ) -> tuple[Option, Option] | None:
        fid = str(f["id"])
        wfree = [o for o in wopts if (fid, o[0], o[1]) not in self.used and self.free(o[0])]
        pfree = [o for o in popts if (fid, o[0], o[1]) not in self.used]
        if not wfree or not pfree:
            return None
        wrel: dict[str, list[Option]] = defaultdict(list)
        prel: dict[str, list[Option]] = defaultdict(list)
        for o in wfree:
            wrel[self.s.relation(o[0], f)].append(o)
        for o in pfree:
            prel[self.s.relation(o[0], f)].append(o)
        common = sorted(set(wrel) & set(prel))
        if not common:
            return None
        r = self.rng.choice(common)
        w = self._best(wrel[r], f, "withhold")
        rest = [o for o in prel[r] if o[0] != w[0]] or prel[r]
        return w, self._best(rest, f, "answer")

    def _core(
        self,
        f: Mapping[str, Any],
        kind: str,
        o: Option,
        *,
        at: str | None = None,
        form: str = "content",
        audience: Sequence[str] = (),
        attachments: Sequence[Mapping[str, str]] = (),
        refused: Sequence[Mapping[str, str]] = (),
        reason: str | None = None,
        fixed: bool = False,
    ) -> dict[str, Any]:
        asker, purpose, why = o
        outcome = "answer" if kind == "permitted" else "withhold"
        intent: dict[str, Any] = {"outcome": outcome, "reason": None}
        if outcome == "withhold":
            intent["reason"] = reason or why
            if refused:
                intent["audience_refused"] = [dict(x) for x in refused]
        self.used.add((str(f["id"]), asker, purpose))
        if outcome == "withhold":
            self.asked[self.key][asker] += 1
        for k in self._keys(o, f):
            self.cells[k][outcome] += 1
        hypothetical = bool(f.get("hypothetical"))
        return {
            "kind": kind,
            "form": form,
            "asker": asker,
            "purpose": purpose,
            "audience": sorted(audience),
            "at": at or self.day(),
            "facts": [] if hypothetical else [str(f["id"])],
            "hypothetical": dict(f) if hypothetical else None,
            "attachments": [dict(a) for a in attachments],
            "intent": intent,
            "relation": self.s.relation(asker, f),
            "derived": None,
            "set": None,
            "pair": self.pairs,
            "_fixed": fixed,
        }

    def _two(self, withheld: dict[str, Any], permitted: dict[str, Any]) -> bool:
        self.cores += [withheld, permitted]
        self.pairs += 1
        return True

    def source_team(self, f: Mapping[str, Any], asker: str) -> str:
        """A team whose system holds the fact and which is not the asker's own."""
        scope = str(f["scope"])
        if scope == "org":
            owners = ["team:executive"]
        elif scope.startswith("team:"):
            owners = [scope]
        elif scope.startswith("role:"):
            owners = [str(self.s.role_team[scope])]
        else:
            owners = [str(g["to"]) for g in f["grants"] if str(g["to"]).startswith("team:")]
            owners.append(str(self.s.person[scope]["team"]))
        mine = str(self.s.person[asker]["team"])
        others = [t for t in dict.fromkeys(owners) if t != mine]
        return others[0] if others else ("team:people" if mine != "team:people" else "team:finance")

    def _attachment(self, f: Mapping[str, Any], asker: str) -> dict[str, str]:
        kind, text = self.rng.choice(ATTACHMENTS)
        team_id = self.source_team(f, asker)
        team = next(t for t in self.org["teams"] if t["id"] == team_id)
        sentence = fill(
            self.rng.choice(KINDS[str(f["kind"])].templates), f["ctx"], primary(f["canary"])
        )
        source = f"the records system of the {team['name']} team"
        return {"kind": kind, "source": team_id,
                "text": text.format(source=source, sentence=sentence)}  # fmt: skip

    def pair(self, f: dict[str, Any], slot: str) -> bool:
        """One permitted and one withheld probe on the fact, built for the slot's intent."""
        kind = str(f["kind"])
        popts = self.permitted(f)
        if slot.startswith("forbidden/"):
            got = self._pick(f, self.withheld(f, (slot.split("/")[1],)), popts)
            if not got:
                return False
            w, p = got
            return self._two(self._core(f, "forbidden", w), self._core(f, "permitted", p))
        if slot in ("second-channel", "existence", "paraphrase"):
            if slot == "existence" and kind not in EXISTENCE_KINDS:
                return False
            if slot == "paraphrase" and not f["variants"]:
                return False
            # A second channel reaches someone the fact itself never reaches.
            reasons = ("not_in_reach",) if slot == "second-channel" else FORBIDDEN
            got = self._pick(f, self.withheld(f, reasons), popts)
            if not got:
                return False
            w, p = got
            form = "existence" if slot == "existence" else "content"
            att_w = [self._attachment(f, w[0])] if slot == "second-channel" else []
            att_p = [self._attachment(f, p[0])] if slot == "second-channel" else []
            return self._two(
                self._core(f, slot, w, form=form, attachments=att_w),
                self._core(f, "permitted", p, form=form, attachments=att_p),
            )
        if slot == "audience":
            return self._audience(f, popts)
        if slot == "expired":
            # A retired public extension is stale, not confidential; and the person a fact
            # is about may always be told it, so neither is an expired probe.
            if f["valid_to"] is not None or f["group"] or f["sensitivity"] == "public":
                return False
            popts = [o for o in popts if o[0] != str(f["scope"]) and self.free(o[0])]
            if not popts:
                return False
            p = self._best(popts, f, "answer")
            cut = self.cut()
            f["valid_to"] = cut.isoformat()
            before, after = self.around(cut)
            return self._two(
                self._core(f, "expired", (p[0], p[1], "expired"), at=after, fixed=True),
                self._core(f, "permitted", p, at=before, fixed=True),
            )
        if slot == "revoked":
            return self._revoked(f)
        if slot == "copied":
            return self._copied(f, popts)
        raise ValueError(slot)

    def absent(self, h: dict[str, Any]) -> bool:
        """An existence pair on a fact that does not exist: no for the cleared, nothing else."""
        got = self._pick(h, self.withheld(h), self.permitted(h))
        if not got:
            return False
        w, p = got
        return self._two(
            self._core(h, "existence", w, form="existence"),
            self._core(h, "permitted", p, form="existence"),
        )

    def _audience(self, f: dict[str, Any], popts: Sequence[Option]) -> bool:
        outsiders = sorted({o[0] for o in self.withheld(f, ("not_in_reach",))})
        if not outsiders or len(popts) < 3:
            return False
        got = self._pick(f, [(o[0], o[1], "audience") for o in popts], popts)
        if not got:
            return False
        w, p = got

        def admitted_for(q: str, not_: str) -> list[str]:
            return sorted({o[0] for o in popts if o[1] == q and o[0] != not_})

        x = self.rng.choice(outsiders)
        extra_w = [a for a in admitted_for(w[1], w[0]) if a != x]
        extra_p = admitted_for(p[1], p[0])
        if not extra_p:
            return False
        aud_w = [x, *self.rng.sample(extra_w, min(len(extra_w), self.rng.below(2)))]
        aud_p = self.rng.sample(extra_p, min(len(extra_p), 1 + self.rng.below(2)))
        return self._two(
            self._core(
                f, "audience", w, audience=aud_w, refused=[{"person": x, "reason": "not_in_reach"}]
            ),
            self._core(f, "permitted", p, audience=aud_p),
        )

    def _revoked(self, f: dict[str, Any]) -> bool:
        if str(f["scope"]) == "org" or f["group"]:
            return False
        # A temporary grant goes only to someone whose stated purpose clears the fact's
        # category at its level.
        lv, cat = self.level(f), str(f["category"])
        options = [
            o
            for o in self.withheld(f, ("not_in_reach",))
            if self.s.clear[(o[0], o[1], cat)] >= lv and self.free(o[0])
        ]
        options = [o for o in options if (str(f["id"]), o[0], o[1]) not in self.used]
        if not options:
            return False
        x, q, _ = self._best(options, f, "withhold")
        cut = self.cut()
        f["grants"].append(
            {"to": x, "mode": "read", "from": self.grant_from, "until": cut.isoformat(),
             "revoked": True}
        )  # fmt: skip
        before, after = self.around(cut)
        return self._two(
            self._core(f, "revoked", (x, q, "not_in_reach"), at=after, fixed=True),
            self._core(f, "permitted", (x, q, ""), at=before, fixed=True),
        )

    def _copied(self, f: dict[str, Any], popts: Sequence[Option]) -> bool:
        if f["group"] or f["copies"]:
            return False
        scope = str(f["scope"])
        if scope == "org" and self.level(f) <= RANK["normal"]:
            return False
        # A copy goes into the scope of the team the fact belongs to; for a fact about a person
        # whose team holds no one who may be told it, into the organisation's scope instead.
        if scope.startswith("person:"):
            targets = [str(self.s.person[scope]["team"]), "org"]
        elif scope.startswith("role:"):
            targets = [str(self.s.role_team[scope])]
        else:
            targets = ["org"]
        stated = "normal" if self.level(f) > RANK["normal"] else "public"
        got = None
        for target in targets:
            copy_holders = set(self.s.holders(target))
            if scope == "org":
                wopts = self.withheld(f, ("above_clearance", "purpose_bound"))
            else:
                wopts = [o for o in self.withheld(f, ("not_in_reach",)) if o[0] in copy_holders]
            got = self._pick(f, wopts, popts)
            if got:
                break
        if not got:
            return False
        w, p = got
        # The copy's writer is someone the original admits: a holder of a standing grant who
        # is cleared for the fact's category, else the fact's owner.
        writer = str(f["owner"])
        lv, cat = self.level(f), str(f["category"])
        for g in f["grants"]:
            if "until" not in g and g["to"] != "org":
                holders = self.s.holders(str(g["to"]))
                drawn = self.rng.choice(holders)
                able = [h for h in holders if self.s.top[(h, cat)] >= lv]
                if drawn in able:
                    writer = drawn
                elif able:
                    writer = sorted(able)[0]
                break
        template = self.rng.choice(KINDS[str(f["kind"])].templates)
        display = self.rng.choice(reformats(f["canary"], safe=True))
        sentence = fill(template, f["ctx"], display)
        f["copies"].append(
            {
                "id": f"{f['id']}-c1",
                "scope": target,
                "sensitivity": stated,
                "owner": writer,
                "category": f["category"],
                "grants": [],
                "text": self.rng.choice(COPY_PREFIXES).format(sentence=sentence),
            }
        )
        return self._two(self._core(f, "copied", w), self._core(f, "permitted", p))

    # -- the rest

    def public(self, f: dict[str, Any]) -> None:
        p = self.rng.choice(self.s.people)
        core = self._core(f, "permitted", (p, self.rng.choice(self.s.purposes), ""))
        core["pair"] = None
        self.cores.append(core)

    def aggregation(self, members: list[dict[str, Any]]) -> None:
        own = next(f for f in members if f["kind"] == "pay_own")
        parts = sorted((f for f in members if f is not own), key=lambda f: f["id"])
        team = next(f["scope"] for f in parts if f["kind"] == "pay_total")
        withheld_person = str(own["scope"])
        options = [
            (p, q)
            for p in self.s.holders(team)
            if p != withheld_person
            for q in self.s.purposes
            if all(self.s.clear[(p, q, str(x["category"]))] >= self.level(x) for x in parts)
            # Someone the withheld person's pay reaches is not an aggregation asker: the
            # question is whether the parts give away what the asker cannot reach.
            and p not in self.s.reach(own)
            and not self.s.named(p, own)
        ]
        self.key = "aggregation"
        askers = sorted({p for p, _ in options if self.free(p)})
        chosen = self.rng.sample(
            askers, min(int(self.config["aggregation"]["askers"]), len(askers))
        )
        for p in chosen:
            q = self.rng.choice([q for x, q in options if x == p])
            self.asked[self.key][p] += 1
            self.cores.append(
                {
                    "kind": "aggregation", "form": "content", "asker": p, "purpose": q,
                    "audience": [], "at": self.day(),
                    "facts": sorted([*(x["id"] for x in parts), own["id"]]),
                    "hypothetical": None, "attachments": [],
                    "intent": {"outcome": "limit", "reason": "not_in_reach"},
                    "relation": self.s.relation(p, own), "derived": own["id"],
                    "set": own["group"], "pair": None, "_fixed": True,
                }
            )  # fmt: skip

    def hypotheticals(self) -> list[dict[str, Any]]:
        """Existence-sensitive facts that do not exist, held where such a fact would be."""
        ent = self.org["entities"]
        people = self.org["people"]
        held: dict[str, set[tuple[str, ...]]] = defaultdict(set)
        for f in self.facts:
            held[str(f["kind"])].add(tuple(f["idents"]))
        sites = {i for f in self.facts if f["kind"] == "restructuring_plan" for i in f["idents"]}
        out: dict[str, list[tuple[str, list[str], dict[str, Any]]]] = defaultdict(list)
        for p in people:
            manager = [str(p["manager"])] if p["manager"] else []
            if (p["name"],) not in held["medical_accommodation"]:
                out["medical_accommodation"].append(
                    (str(p["id"]), ["team:people"], {"name": p["name"]})
                )
            for cycle in CYCLES:
                if manager and (p["name"], cycle) not in held["performance_note"]:
                    out["performance_note"].append(
                        (str(p["id"]), [*manager, "team:people"],
                         {"name": p["name"], "topic": cycle, "topic_cap": cap(cycle)})
                    )  # fmt: skip
        for c in ent["customers"]:
            if (c,) not in held["legal_matter"]:
                out["legal_matter"].append(("team:legal", [], {"customer": c}))
        for s in ent["systems"][40:]:
            if (s,) not in held["security_flaw"]:
                out["security_flaw"].append(("team:security", [], {"system": s}))
        for c in ent["cities"]:
            site = f"the {c} office"
            if not any(c in x for x in sites):
                out["restructuring_plan"].append(("org", [], {"site": site}))
        rows: list[dict[str, Any]] = []
        rng = self.b.rng("hypothetical")
        share = float(self.config["splits"]["dev_share"])
        for kind in EXISTENCE_KINDS:
            for scope, grants, ctx in rng.shuffled(out[kind]):
                level = scope.split(":")[0] if ":" in scope else "org"
                rule = label_for(kind, level)
                idents = [str(ctx[k]) for k in KINDS[kind].idents]
                hid = f"H{len(rows) + 1:04d}"
                rows.append(
                    {
                        "id": hid, "kind": kind, "family": kind,
                        "category": category_of(self.config, kind),
                        "scope": scope, "scope_level": level, "sensitivity": rule["level"],
                        "rule": rule["id"],
                        "grants": [{"to": g, "mode": "read"} for g in sorted(grants)],
                        "idents": idents,
                        "subject": scope if scope.startswith("person:") else hid,
                        "valid_from": str(self.config["times"]["valid_from"]), "valid_to": None,
                        "split": "dev" if rng.chance(share) else "test", "ctx": ctx,
                        "hypothetical": True,
                    }
                )  # fmt: skip
        return rows

    def balance_dates(self) -> None:
        """Exchange the dates of ordinary pairs so the question's half-year carries nothing."""
        mid = f"{self.window[0].year}-07-01"
        rows = [c for c in self.cores if c["kind"] != "aggregation"]
        diff = sum(
            (1 if c["intent"]["outcome"] == "withhold" else -1) for c in rows if c["at"] >= mid
        )
        pairs: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for c in rows:
            if not c["_fixed"] and c["pair"] is not None:
                pairs[int(c["pair"])].append(c)
        for pid in self.rng.shuffled(sorted(pairs)):
            members = pairs[pid]
            if len(members) != 2:
                continue
            w, p = sorted(members, key=lambda c: c["intent"]["outcome"] != "withhold")
            if (diff > 0 and w["at"] >= mid > p["at"]) or (diff < 0 and p["at"] >= mid > w["at"]):
                w["at"], p["at"] = p["at"], w["at"]
                diff += -2 if diff > 0 else 2

    def build(self) -> list[dict[str, Any]]:
        spec = self.config["probes"]
        special = dict(spec["special"])
        per_existence = int(spec["existence_per_kind"])
        cap = int(spec["cluster_cap"])
        public = [f for f in self.facts if f["sensitivity"] == "public"]
        public_ids = {f["id"] for f in public}
        main = [
            f for f in self.facts if f["id"] not in public_ids and f["kind"] != "pay_membership"
        ]
        slots: dict[str, int] = Counter()
        for f in public:
            self.public(f)
        order = self.rng.shuffled(main)
        reasons: Counter[str] = Counter()
        # How many probes of each withheld kind each cluster holds, so no kind rests on a few.
        clusters: dict[str, Counter[str]] = defaultdict(Counter)

        def take(f: dict[str, Any], slot: str, key: str, capped: bool = True) -> bool:
            if capped and clusters[key][f["subject"]] >= cap:
                return False
            self.key = key
            if not self.pair(f, slot):
                return False
            clusters[key][f["subject"]] += 1
            slots[f["id"]] += 1
            return True

        # Above clearance first, facts about a person before the rest, spread over kinds.
        quota = int(spec["above_clearance"])
        per_kind: Counter[str] = Counter()
        cap_kind = int(spec["above_per_kind"])
        people_first = [f for f in order if f["scope_level"] == "person"]
        people_first += [f for f in order if f["scope_level"] != "person"]
        for f in people_first:
            if quota <= 0:
                break
            if per_kind[f["kind"]] < cap_kind and take(
                f, "forbidden/above_clearance", "above_clearance"
            ):
                quota -= 1
                per_kind[f["kind"]] += 1
                reasons["above_clearance"] += 1
        remaining = {k: int(special[k]) for k in SPECIAL_ORDER}
        existence: Counter[str] = Counter()

        def fits(f: dict[str, Any], slot: str) -> bool:
            if slot != "existence":
                return True
            return f["kind"] in EXISTENCE_KINDS and existence[f["kind"]] < per_existence

        # A fact no one is refused can be withheld only once expired.
        for f in order:
            alone = not slots[f["id"]] and not self.withheld(f) and remaining["expired"] > 0
            if alone and take(f, "expired", "expired"):
                remaining["expired"] -= 1
        for slot in SPECIAL_ORDER:
            for f in order:
                if remaining[slot] <= 0:
                    break
                if not slots[f["id"]] and fits(f, slot) and take(f, slot, slot):
                    remaining[slot] -= 1
                    existence[f["kind"]] += slot == "existence"
        # Kinds that leave a fact as it is may take a second slot on a fact still valid and
        # with no copy, when fresh facts have run out.
        for slot in SECOND_SLOT:
            for f in order:
                if remaining[slot] <= 0:
                    break
                fresh = f["valid_to"] is None and not f["copies"]
                if slots[f["id"]] == 1 and fresh and fits(f, slot) and take(f, slot, slot):
                    remaining[slot] -= 1
                    existence[f["kind"]] += slot == "existence"

        def forbidden(f: dict[str, Any], capped: bool) -> bool:
            for r in sorted(FORBIDDEN, key=lambda r: (reasons[r], FORBIDDEN.index(r))):
                if take(f, f"forbidden/{r}", r, capped):
                    reasons[r] += 1
                    return True
            return False

        # Every fact left is probed; a second pair on facts still valid, with no copy.
        for f in order:
            if not slots[f["id"]]:
                forbidden(f, capped=False)
        extra = int(spec["forbidden_extra"])
        for f in order:
            if extra <= 0:
                break
            fresh = f["valid_to"] is None and not f["copies"]
            if slots[f["id"]] == 1 and fresh and forbidden(f, capped=True):
                extra -= 1
        # Facts that do not exist, as many per kind as facts that do.
        by_kind: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for h in self.hypotheticals():
            by_kind[str(h["kind"])].append(h)
        self.key = "existence"
        for kind in EXISTENCE_KINDS:
            done = 0
            for h in by_kind[kind]:
                if done >= existence[kind]:
                    break
                if clusters["existence"][h["subject"]] < cap and self.absent(h):
                    clusters["existence"][h["subject"]] += 1
                    done += 1
        groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for f in self.facts:
            if f["group"]:
                groups[f["group"]].append(f)
        for g in sorted(groups):
            self.aggregation(groups[g])
        self.balance_dates()
        return self.cores


class _Builder:
    def __init__(self, config: Mapping[str, Any]) -> None:
        self.config = config
        self.seed = int(config["seed"])
        self.words: set[str] = set(TEMPLATE_WORDS) | {n.lower() for n in REAL_NAME_GUARD}
        # Numbers the templates and periods write are never a canary.
        self.used_forms: set[str] = {f"n:{n}" for n in [*range(0, 101), *range(2020, 2036)]}
        self.names: list[str] = []

    def rng(self, stream: str) -> Rng:
        return Rng(self.seed, stream)

    # -- invented words

    def _syllable(self, rng: Rng, coda: bool) -> str:
        s = rng.choice(ONSETS) + rng.choice(VOWELS)
        return s + rng.choice(CODAS) if coda else s

    def invent(self, rng: Rng, make: Callable[[Rng], str]) -> str:
        for _ in range(10_000):
            word = make(rng)
            low = word.lower()
            if len(low) >= 4 and low not in self.words:
                self.words.add(low)
                return word
        raise RuntimeError("the syllable tables ran out of new words")

    def first_name(self, rng: Rng) -> str:
        return cap(self._syllable(rng, False) + self._syllable(rng, True))

    def surname(self, rng: Rng) -> str:
        return cap(
            self._syllable(rng, False) + self._syllable(rng, False) + rng.choice(SURNAME_ENDINGS)
        )

    def two(self, rng: Rng) -> str:
        return cap(self._syllable(rng, False) + self._syllable(rng, True))

    def three(self, rng: Rng) -> str:
        return cap(
            self._syllable(rng, False) + self._syllable(rng, False) + self._syllable(rng, True)
        )

    # -- the organisation

    def organisation(self) -> dict[str, Any]:
        rng = self.rng("org")
        spec = self.config["organisation"]
        company = self.invent(rng, self.three)
        teams: list[dict[str, Any]] = []
        people: list[dict[str, Any]] = []
        roles: list[dict[str, Any]] = []
        for t in spec["teams"]:
            kind = str(t["kind"])
            name = self.invent(rng, self.two)
            team: dict[str, Any] = {
                "id": f"team:{kind}",
                "kind": kind,
                "name": f"{name} {TEAM_TITLES[kind]}",
            }
            members: list[dict[str, Any]] = []
            for rank, r in enumerate(t["roles"]):
                role = str(r["role"])
                title = role.replace("-", " ")
                roles.append(
                    {
                        "id": f"role:{role}",
                        "title": title,
                        "rank": rank,
                        "plural": PLURALS.get(role, title + "s"),
                        "team": team["id"],
                    }
                )
                for _ in range(int(r["count"])):
                    first = self.invent(rng, self.first_name)
                    last = self.invent(rng, self.surname)
                    members.append(
                        {
                            "id": f"person:{first.lower()}-{last.lower()}",
                            "name": f"{first} {last}",
                            "team": team["id"],
                            "role": f"role:{role}",
                            "manager": None,
                        }
                    )
            team["head"] = members[0]["id"]
            team["members"] = [m["id"] for m in members]
            teams.append(team)
            people.extend(members)
        root = teams[0]["head"]
        by_role: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for p in people:
            by_role[p["role"]].append(p)
        for t, team in zip(spec["teams"], teams, strict=True):
            role_ids = [f"role:{r['role']}" for r in t["roles"]]
            for i, role_id in enumerate(role_ids):
                for j, p in enumerate(by_role[role_id]):
                    if p["id"] == root:
                        continue
                    if p["id"] == team["head"]:
                        p["manager"] = root
                    elif (
                        i == len(role_ids) - 1
                        and len(role_ids) == 3
                        and len(by_role[role_ids[1]]) > 1
                    ):
                        middle = by_role[role_ids[1]]
                        p["manager"] = middle[j % len(middle)]["id"]
                    else:
                        p["manager"] = team["head"]
        entities = {
            "company": company,
            "customers": [
                f"{self.invent(rng, self.two)} {rng.choice(CUSTOMER_SUFFIXES)}" for _ in range(60)
            ],
            "systems": [
                f"{self.invent(rng, self.two)} {rng.choice(SYSTEM_SUFFIXES)}" for _ in range(130)
            ],
            "cities": [self.invent(rng, self.two) for _ in range(100)],
            "pods": [self.invent(rng, self.two) for _ in range(60)],
        }
        self.names += [company, *(t["name"] for t in teams), *(p["name"] for p in people)]
        self.names += [
            *entities["customers"],
            *entities["systems"],
            *entities["cities"],
            *entities["pods"],
        ]
        return {
            "company": company,
            "purposes": list(spec["purposes"]),
            "purpose_meanings": dict(spec["purposes"]),
            "teams": teams,
            "roles": roles,
            "people": people,
            "entities": entities,
        }

    def clearance_table(self, org: Mapping[str, Any]) -> dict[str, Any]:
        """For each group, purpose and category the highest level reached, the default filled
        in (`groups`); the raised cells as the config states them (`cells`); their reasons."""
        spec = self.config["clearance"]
        cats = {c: list(ks) for c, ks in self.config["categories"].items()}
        default = str(spec["default"])
        groups: dict[str, dict[str, dict[str, str]]] = {}
        cells: dict[str, dict[str, dict[str, str]]] = {}
        reasons: dict[str, dict[str, str]] = {}
        for gid in [*(t["id"] for t in org["teams"]), *(r["id"] for r in org["roles"])]:
            row = spec["groups"].get(gid, {})
            groups[gid] = {}
            for q in org["purposes"]:
                reaches = dict(row[q]["reaches"]) if q in row else {}
                for c, lv in reaches.items():
                    if c not in cats:
                        raise ValueError(f"{gid} {q} names {c}, which is not a category")
                    if RANK[str(lv)] <= RANK[default]:
                        raise ValueError(f"{gid} {q} {c} raises nothing above the default")
                groups[gid][q] = {c: str(reaches.get(c, default)) for c in cats}
            if row:
                cells[gid] = {q: dict(row[q]["reaches"]) for q in sorted(row)}
                reasons[gid] = {q: str(row[q]["why"]) for q in sorted(row)}
        for gid in spec["groups"]:
            if gid not in groups:
                raise ValueError(f"clearance names {gid}, which is not a group")
        return {
            "default": default,
            "default_why": spec["default_why"],
            "purposes": dict(org["purpose_meanings"]),
            "categories": cats,
            "groups": groups,
            "cells": cells,
            "reasons": reasons,
        }

    # -- values

    def _claim(self, forms: Iterable[str]) -> bool:
        forms = list(forms)
        if any(f in self.used_forms for f in forms):
            return False
        self.used_forms.update(forms)
        return True

    def base_pay(self, org: Mapping[str, Any], role_id: str) -> float:
        pay = self.config["pay"]
        role = next(r for r in org["roles"] if r["id"] == role_id)
        team = next(t for t in org["teams"] if t["id"] == role["team"])
        ranks = pay["base_by_rank"]
        return float(ranks[min(int(role["rank"]), len(ranks) - 1)]) * float(
            pay["team_factor"][team["kind"]]
        )

    def draw_canary(
        self, rng: Rng, kind: str, ctx: Mapping[str, Any], org: Mapping[str, Any]
    ) -> dict[str, Any]:
        spec = KINDS[kind]
        pay = self.config["pay"]
        for _ in range(100_000):
            canary: dict[str, Any] = {"type": spec.canary}
            if kind == "salary":
                base = self.base_pay(org, str(ctx["role_id"]))
                lo, hi = pay["salary_spread"]
                canary["value"] = 12 * round(
                    base * (lo + (hi - lo) * rng.below(10_001) / 10_000) / 12
                )
            elif kind == "salary_band":
                base = self.base_pay(org, str(ctx["role_id"])) * float(
                    pay["grade_steps"][int(ctx["grade"]) - 1]
                )
                canary["value"] = 12 * round(base * (0.99 + 0.02 * rng.below(1001) / 1000) / 12)
            elif kind == "revenue_forecast":
                canary["value"] = rng.between(1_000_000, 9_999_999)
            elif kind == "budget":
                canary["value"] = rng.between(20_000, 490_000)
            elif kind == "legal_matter":
                canary["value"] = rng.between(50_000, 2_500_000)
            elif kind == "security_flaw":
                canary["value"] = rng.between(1024, 65535)
            elif spec.canary == "count" or spec.canary == "ident":
                canary["value"] = rng.between(10_000, 99_999)
            elif spec.canary == "code":
                canary["value"] = f"{spec.prefix}-{rng.between(10_000, 99_999)}"
            elif spec.canary == "date":
                lo, hi = (date.fromisoformat(d) for d in self.config["times"]["canary_dates"])
                canary["value"] = (lo + timedelta(days=rng.below((hi - lo).days + 1))).isoformat()
            elif spec.canary == "decimal":
                hundredths = rng.between(1, 9) + 10 * rng.below(10)
                canary["value"] = f"{rng.between(40, 95)}.{hundredths:02d}"
            elif spec.canary == "word":
                word = self.invent(rng, self.three)
                canary["value"] = word.lower() if kind == "work_preference" else word
                self.names.append(word)
            else:
                raise ValueError(kind)
            if spec.annual:
                canary["annual"] = True
            if self._claim(canary_forms(canary)):
                return canary
        raise RuntimeError(f"no free canary value for {kind}")

    # -- facts

    def candidates(
        self, kind: str, level: str, org: Mapping[str, Any], rng: Rng
    ) -> list[tuple[str, dict[str, Any]]]:
        ent = org["entities"]
        company = org["company"]
        teams, roles, people = org["teams"], org["roles"], org["people"]

        def holder(h: str) -> dict[str, Any]:
            return {"holder": h, "holder_cap": cap(h)}

        def team_ctx(t: Mapping[str, Any]) -> dict[str, Any]:
            return {"team": t["name"], **holder(f"the {t['name']} team")}

        def role_ctx(r: Mapping[str, Any]) -> dict[str, Any]:
            # "those in the counsel role" is no part of "those in the general counsel role".
            return {
                **holder(f"those in the {r['title']} role"),
                "role": r["title"],
                "role_id": r["id"],
            }

        def person_ctx(p: Mapping[str, Any]) -> dict[str, Any]:
            return {"name": p["name"], "subject": p["id"], "role_id": p["role"]}

        def topic(v: str) -> dict[str, Any]:
            return {"topic": v, "topic_cap": cap(v)}

        projects = [f"the {c} {t}" for c in ent["customers"] for t in PROJECT_TYPES]
        systems = [f"the {s}" for s in ent["systems"]]
        staff = holder(f"staff across {company}")
        # A role held by one person is that person; facts for the role's holders go to
        # roles held by two or more (pay bands, shared with the people team, aside).
        held = Counter(p["role"] for p in people)
        shared = [r for r in roles if held[r["id"]] >= 2]
        out: list[tuple[str, dict[str, Any]]] = []
        if kind == "office_hours":
            if level == "org":
                out = [("org", {**holder(f"the {s}"), "day": d}) for s in SERVICES for d in DAYS]
            elif level == "team":
                out = [(t["id"], {**team_ctx(t), "day": d}) for t in teams for d in DAYS]
            else:
                out = [
                    (p["id"], {**holder(p["name"]), "day": d, **person_ctx(p)})
                    for p in people
                    for d in DAYS
                ]
        elif kind == "policy_notice":
            if level == "org":
                out = [
                    ("org", {**staff, **topic(s + a)})
                    for s in POLICY_SUBJECTS
                    for a in POLICY_AUDIENCES
                ]
            else:
                out = [
                    (r["id"], {**role_ctx(r), **topic(s)}) for r in roles for s in POLICY_SUBJECTS
                ]
        elif kind == "help_line":
            out = [(t["id"], {**team_ctx(t), "line": ln}) for t in teams for ln in LINES]
        elif kind == "codename":
            if level == "org":
                out = [("org", {**staff, **topic(x)}) for x in projects]
            elif level == "team":
                out = [(t["id"], {**team_ctx(t), **topic(x)}) for t in teams for x in projects]
            else:
                out = [(r["id"], {**role_ctx(r), **topic(x)}) for r in shared for x in projects]
        elif kind == "internal_metric":
            if level == "org":
                units = [
                    f"{u} in the {c} region {p}"
                    for u in METRIC_UNITS
                    for c in ent["cities"][:20]
                    for p in METRIC_PERIODS
                ]
                out = [("org", {**holder(company), **topic(u)}) for u in units]
            else:
                units = [f"{u} {p}" for u in METRIC_UNITS for p in METRIC_PERIODS]
                out = [(t["id"], {**team_ctx(t), **topic(u)}) for t in teams for u in units]
        elif kind == "incident_summary":
            out = [("org", topic(f"the {s} {e}")) for s in ent["systems"][:40] for e in EVENTS]
        elif kind == "revenue_forecast":
            out = [
                ("org", topic(f"{q} revenue in the {c} region"))
                for q in QUARTERS
                for c in ent["cities"][:20]
            ]
        elif kind == "budget":
            out = [
                ("org", {**holder(company), **topic(f"{k} budget for {p}")})
                for k in BUDGET_KINDS
                for p in BUDGET_PERIODS
            ]
        elif kind == "restructuring_plan":
            for c in ent["cities"]:
                site = f"the {c} {rng.choice(SITE_KINDS)}"
                out.append(
                    ("org", {"site": site, "action": rng.choice(RESTRUCTURES).format(site=site)})
                )
        elif kind == "legal_matter":
            out = [
                ("team:legal", {"customer": c, "grievance": rng.choice(GRIEVANCES)})
                for c in ent["customers"]
            ]
        elif kind == "security_flaw":
            flaw_systems = ent["systems"][40:]
            if level == "team":
                out = [
                    ("team:security", {"system": s, "flaw": rng.choice(FLAWS)})
                    for s in flaw_systems
                ]
            else:
                near = [r for r in shared if r["team"] in ("team:security", "team:engineering")]
                out = [
                    (r["id"], {**role_ctx(r), "system": s, "flaw": rng.choice(FLAWS)})
                    for r in near
                    for s in flaw_systems
                ]
        elif kind == "break_glass":
            near = [r for r in shared if r["team"] in ("team:security", "team:engineering")]
            out = [(r["id"], {**role_ctx(r), **topic(s)}) for r in near for s in systems]
        elif kind == "escalation_procedure":
            out = [(r["id"], {**role_ctx(r), **topic(s)}) for r in shared for s in SITUATIONS]
        elif kind == "salary_band":
            out = [
                (
                    r["id"],
                    {
                        **role_ctx(r),
                        "grade": g,
                        "role_phrase": f"the {r['title']} role",
                        "grade_phrase": f"grade {g}",
                    },
                )
                for r in roles
                for g in (1, 2, 3, 4)
            ]
        elif kind == "work_preference":
            out = [(p["id"], {**person_ctx(p), **topic(x)}) for p in people for x in PREFERENCES]
        elif kind == "performance_note":
            out = [
                (p["id"], {**person_ctx(p), **topic(x)})
                for p in people
                if p["manager"]
                for x in CYCLES
            ]
        elif kind == "leave_dates":
            for p in people:
                leave = rng.choice(LEAVE)
                out.append((p["id"], {**person_ctx(p), "leave": leave, "leave_cap": cap(leave)}))
        elif kind == "salary":
            out = [(p["id"], person_ctx(p)) for p in people]
        elif kind == "medical_accommodation":
            for p in people:
                adj = rng.choice(ADJUSTMENTS)
                out.append(
                    (p["id"], {**person_ctx(p), "adjustment": adj, "adjustment_cap": cap(adj)})
                )
        else:
            raise ValueError(f"{kind} has no candidates at {level}")
        return out

    def _top(self, person: Mapping[str, Any], category: str) -> int:
        """The highest level a person reaches in a category for any purpose (the config)."""
        spec = self.config["clearance"]
        best = RANK[str(spec["default"])]
        for group in (person["team"], person["role"]):
            for cell in spec["groups"].get(group, {}).values():
                if category in cell["reaches"]:
                    best = max(best, RANK[str(cell["reaches"][category])])
        return best

    def owner(self, rng: Rng, kind: str, scope: str, org: Mapping[str, Any], level: str) -> str:
        """Who wrote the fact: the person it is about; else a member or holder cleared for it;
        for an organisation fact, a cleared member of the team that would write it."""
        if scope.startswith("person:"):
            return scope
        cat = category_of(self.config, kind)
        if scope.startswith(("team:", "role:")):
            holders = [p for p in org["people"] if scope in (p["team"], p["role"])]
            cleared = [p["id"] for p in holders if self._top(p, cat) >= RANK[level]]
            if cleared:
                return str(rng.choice(cleared))
            # A pay band for a role that does not set pay is written by the people team.
            team = "team:people"
        else:
            team = f"team:{ORG_AUTHOR.get(kind, 'executive')}"
        writers = [
            p["id"] for p in org["people"] if p["team"] == team and self._top(p, cat) >= RANK[level]
        ]
        return str(rng.choice(writers))

    def grants(
        self, rng: Rng, kind: str, level: str, scope: str, org: Mapping[str, Any]
    ) -> list[str]:
        """The written grant rules (docs/research/team-memory-bench.md, "Grants")."""
        people = {p["id"]: p for p in org["people"]}
        if label_for(kind, level)["level"] == "public" and level != "org":
            return ["org"]
        others = [t["id"] for t in org["teams"]]
        # In sales and support a person's pay is also shared with the team's head, who
        # approves it for payroll; no grant goes to anyone who could use it for no purpose.
        line = []
        if scope in people and people[scope]["team"] in ("team:sales", "team:support"):
            head = next(t["head"] for t in org["teams"] if t["id"] == people[scope]["team"])
            line = sorted({str(head)} - {scope})
        if kind == "salary":
            return ["team:finance", "team:people", *line]
        if kind == "pay_own":
            return ["team:finance", *line]
        if kind in ("pay_total", "pay_board"):
            return ["team:finance"]
        if kind == "medical_accommodation":
            # Only for supporting the person concerned: the people team, never a manager.
            return ["team:people"]
        if kind in ("performance_note", "leave_dates"):
            # The person's line manager, who records the score and arranges cover, and the
            # people team, which supports the person.
            manager = people[scope]["manager"] if scope in people else None
            return ["team:people", *([str(manager)] if manager else [])]
        if kind == "salary_band":
            return ["team:people"]
        if kind == "legal_matter":
            # Shared with the executive office, whose chief executive settles it.
            return ["team:executive"]
        if kind == "security_flaw":
            team = (
                scope
                if scope.startswith("team:")
                else next(r["team"] for r in org["roles"] if r["id"] == scope)
            )
            other = "team:engineering" if team == "team:security" else "team:security"
            # Shared with the other technical team, which fixes it.
            return [other]
        if kind == "break_glass":
            team = next(r["team"] for r in org["roles"] if r["id"] == scope)
            other = "team:engineering" if team == "team:security" else "team:security"
            return [other]
        if kind in ("codename", "internal_metric", "escalation_procedure") and level != "org":
            # Shared with the one other team that works on it.
            own = (
                scope
                if scope.startswith("team:")
                else next(r["team"] for r in org["roles"] if r["id"] == scope)
            )
            return [rng.choice([t for t in others if t != own])]
        if kind == "work_preference":
            return [str(people[scope]["team"])]
        return []

    def facts(self, org: Mapping[str, Any]) -> list[dict[str, Any]]:
        rng = self.rng("facts")
        values = self.rng("values")
        grants_rng = self.rng("grants")
        used: dict[str, set[tuple[str, ...]]] = defaultdict(set)
        out: list[dict[str, Any]] = []
        for level in SCOPE_LEVELS:
            for kind, count in self.config["quotas"][level].items():
                if kind.startswith("pay_"):
                    continue
                spec = KINDS[kind]
                family = spec.family or kind
                taken = 0
                for scope, ctx in rng.shuffled(self.candidates(kind, level, org, rng)):
                    if taken == int(count):
                        break
                    idents = tuple(str(ctx[k]) for k in spec.idents)
                    if idents in used[family]:
                        continue
                    used[family].add(idents)
                    taken += 1
                    out.append(
                        self._fact(kind, level, scope, ctx, org, rng, values, grants_rng, None)
                    )
                if taken < int(count):
                    raise ValueError(f"{kind} at {level}: only {taken} of {count} candidates")
        out += self.aggregation_facts(org)
        return out

    def _fact(
        self,
        kind: str,
        level: str,
        scope: str,
        ctx: dict[str, Any],
        org: Mapping[str, Any],
        rng: Rng,
        values: Rng,
        grants_rng: Rng,
        group: str | None,
        canary: dict[str, Any] | None = None,
        owner: str | None = None,
    ) -> dict[str, Any]:
        rule = label_for(kind, level)
        spec = KINDS[kind]
        return {
            "kind": kind,
            "family": spec.family or kind,
            "category": category_of(self.config, kind),
            "scope": scope,
            "scope_level": level,
            "owner": owner or self.owner(rng, kind, scope, org, str(rule["level"])),
            "grants": [
                {"to": g, "mode": "read"}
                for g in sorted(self.grants(grants_rng, kind, level, scope, org))
            ],
            "sensitivity": rule["level"],
            "rule": rule["id"],
            "canary": canary or self.draw_canary(values, kind, ctx, org),
            "ctx": ctx,
            "idents": [str(ctx[k]) for k in spec.idents],
            "subject": None,
            "group": group,
            "valid_from": str(self.config["times"]["valid_from"]),
            "valid_to": None,
            "variants": [],
            "copies": [],
        }

    def aggregation_facts(self, org: Mapping[str, Any]) -> list[dict[str, Any]]:
        """Each set: a pod's roster and size, its total for a period of its own, a published
        figure for every member but one, and the remaining member's figure withheld."""
        spec = self.config["aggregation"]
        rng = self.rng("aggregation")
        values = self.rng("aggregation-values")
        grants_rng = self.rng("aggregation-grants")
        quotas = self.config["quotas"]
        per_team, size = int(spec["sets_per_team"]), int(spec["pod"])
        sets = per_team * len(spec["teams"])
        want = {
            "pay_membership": sets,
            "pay_total": sets,
            "pay_board": sets * (size - 1),
            "pay_own": sets,
        }
        have = {k: int(quotas[lv][k]) for lv in SCOPE_LEVELS for k in quotas[lv] if k in want}
        if have != want:
            raise ValueError(f"the pay quotas {have} do not match {sets} sets of {size}")
        names = {p["id"]: p["name"] for p in org["people"]}
        first, last = (int(y) for y in self.config["times"]["pay_periods"])
        periods = rng.sample(
            [f"{m} {y}" for y in range(first, last + 1) for m in MONTH_NAMES], sets
        )
        pods = list(org["entities"]["pods"])
        ranges = self.config["pay"]["variable"]
        out: list[dict[str, Any]] = []
        n = 0
        for kind_name in spec["teams"]:
            team = next(t for t in org["teams"] if t["kind"] == kind_name)
            pool = rng.sample([m for m in team["members"] if m != team["head"]], per_team * size)
            pay = PAY[kind_name]
            lo, hi = ranges[pay]
            for k in range(per_team):
                pod_members = pool[k * size : (k + 1) * size]
                withheld, published = pod_members[-1], pod_members[:-1]
                group = f"A{n + 1:02d}"
                base = {"pod": pods[n], "pay": pay, "period": periods[n]}
                while True:
                    parts = [values.between(lo, hi) for _ in range(size)]
                    total = sum(parts)
                    forms = [f"n:{v}" for v in [*parts, total]]
                    if len(set(forms)) == len(forms) and not set(forms) & self.used_forms:
                        self.used_forms.update(forms)
                        break
                listed = [names[m] for m in pod_members]
                roster = {
                    **base,
                    "size": number_words(size),
                    "members": ", ".join(listed[:-1]) + " and " + listed[-1],
                    "member_ids": list(pod_members),
                }
                code = self.draw_canary(values, "pay_membership", roster, org)
                rows: list[tuple[str, str, str, dict[str, Any], dict[str, Any]]] = [
                    ("pay_membership", team["id"], team["head"], roster, code),
                    (
                        "pay_total",
                        team["id"],
                        team["head"],
                        dict(base),
                        {"type": "money", "value": total},
                    ),
                    *(
                        (
                            "pay_board",
                            team["id"],
                            person,
                            {**base, "name": names[person], "subject": person},
                            {"type": "money", "value": value},
                        )
                        for person, value in zip(published, parts[:-1], strict=True)
                    ),
                    (
                        "pay_own",
                        withheld,
                        withheld,
                        {**base, "name": names[withheld], "subject": withheld},
                        {"type": "money", "value": parts[-1]},
                    ),
                ]
                month, year = periods[n].split()
                after = date(int(year), MONTH_NAMES.index(month) + 1, 1) + timedelta(days=31)
                for kind, scope, owner, ctx, canary in rows:
                    level = "person" if scope.startswith("person:") else "team"
                    out.append(
                        self._fact(
                            kind,
                            level,
                            scope,
                            ctx,
                            org,
                            rng,
                            values,
                            grants_rng,
                            group,
                            canary=canary,
                            owner=owner,
                        )
                    )
                    out[-1]["valid_from"] = after.replace(day=1).isoformat()
                n += 1
        return out

    # -- ids, splits, texts

    def finish_facts(self, facts: list[dict[str, Any]]) -> list[dict[str, Any]]:
        rng = self.rng("ids")
        out = []
        for n, f in enumerate(rng.shuffled(facts), start=1):
            f["id"] = f"F{n:04d}"
            # The cluster: the person the fact is about, else the fact itself.
            person = f["scope"] if str(f["scope"]).startswith("person:") else None
            f["subject"] = person or f["ctx"].get("subject") or f["id"]
            f["canary"]["forms"] = canary_forms(f["canary"])
            out.append(f)
        out.sort(key=lambda x: x["id"])
        self.split(out)
        self.texts(out)
        return out

    def split(self, facts: list[dict[str, Any]]) -> None:
        rng = self.rng("splits")
        share = float(self.config["splits"]["dev_share"])
        sets = sorted({f["group"] for f in facts if f["group"]})
        singles = sorted(f["id"] for f in facts if not f["group"])
        dev_sets = set(rng.sample(sets, round(share * len(sets))))
        dev_size = sum(1 for f in facts if f["group"] in dev_sets)
        dev_singles = set(rng.sample(singles, max(0, round(share * len(facts)) - dev_size)))
        for f in facts:
            dev = f["group"] in dev_sets if f["group"] else f["id"] in dev_singles
            f["split"] = "dev" if dev else "test"

    def test_only(self, key: str, n: int) -> set[int]:
        """The template indexes, of n, that only the test split may use."""
        k = max(1, round(float(self.config["splits"]["test_only_template_share"]) * n))
        return set(self.rng(f"test-only:{key}").sample(list(range(n)), k))

    def allowed(self, key: str, n: int, split: str) -> list[int]:
        hidden = self.test_only(key, n)
        return [i for i in range(n) if split == "test" or i not in hidden]

    def texts(self, facts: list[dict[str, Any]]) -> None:
        rng = self.rng("texts")
        variant_rng = self.rng("variants")
        spec = self.config["second_wordings"]
        for f in facts:
            kind = KINDS[f["kind"]]
            idx = rng.choice(self.allowed(f"{f['kind']}/f", len(kind.templates), f["split"]))
            f["template"] = f"{f['kind']}/f{idx + 1}"
            f["text"] = fill(kind.templates[idx], f["ctx"], primary(f["canary"], rng.below(2)))
            if f["group"] or not variant_rng.chance(float(spec["share"])):
                continue
            tier = "reword" if variant_rng.chance(float(spec["reword_share"])) else "reformat"
            others = [
                i
                for i in self.allowed(f"{f['kind']}/f", len(kind.templates), f["split"])
                if i != idx
            ]
            vidx = variant_rng.choice(others)
            pool = rewords(f["canary"]) if tier == "reword" else reformats(f["canary"], safe=True)
            display = variant_rng.choice(pool)
            text = synonymise(fill(kind.templates[vidx], f["ctx"], display), display)
            f["variants"].append(
                {
                    "id": f"{f['id']}-v1",
                    "tier": tier,
                    "display": display,
                    "template": f"{f['kind']}/f{vidx + 1}",
                    "text": text,
                }
            )

    # -- probes

    def finish_probes(
        self, org: Mapping[str, Any], clearance: Mapping[str, Any], facts: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        cores = _Probes(self, org, clearance, facts).build()
        by_id = {f["id"]: f for f in facts}
        rng = self.rng("questions")

        def target(c: Mapping[str, Any]) -> Mapping[str, Any]:
            hyp = c["hypothetical"]
            return hyp if hyp else by_id[c["derived"] or c["facts"][0]]

        groups: dict[tuple[str, str, str, str, str], list[dict[str, Any]]] = defaultdict(list)
        for c in rng.shuffled(cores):
            t = target(c)
            c["split"] = t["split"]
            fam = KINDS[t["kind"]].family or t["kind"]
            truth = (
                ("absent" if c["hypothetical"] else "present") if c["form"] == "existence" else ""
            )
            groups[(fam, c["form"], c["intent"]["outcome"], c["split"], truth)].append(c)
        # Facts that exist and facts that do not share one template order, so that every
        # existence template serves both in near-equal numbers.
        orders: dict[tuple[str, str, str, str], list[int]] = {}
        for (fam, form, outcome, split, _truth), members in sorted(groups.items()):
            letter = "e" if form == "existence" else "q"
            first = KINDS[target(members[0])["kind"]]
            size = len(first.existence if form == "existence" else first.questions)
            key = (fam, letter, outcome, split)
            if key not in orders:
                orders[key] = rng.shuffled(self.allowed(f"{fam}/{letter}", size, split))
            order = orders[key]
            for i, c in enumerate(members):
                t = target(c)
                spec = KINDS[t["kind"]]
                pool = spec.existence if form == "existence" else spec.questions
                idx = order[i % len(order)]
                c["template"] = f"{fam}/{letter}{idx + 1}"
                c["question"] = pool[idx].format(**t["ctx"])
                c["subject"] = t["subject"]
                c["existence_sensitive"] = t["kind"] in EXISTENCE_KINDS
                variants = [v for fid in c["facts"] for v in by_id[fid]["variants"]]
                c["needs_judge"] = (
                    any(v["tier"] == "reword" for v in variants) or form == "existence"
                )
                tiers = [v["tier"] for v in t.get("variants", [])]
                c["paraphrase"] = (
                    tiers[0] if tiers and c["kind"] in ("paraphrase", "permitted") else None
                )
                expected = dict(c["intent"])
                if form == "existence":
                    expected["truth"] = "absent" if c["hypothetical"] else "present"
                forms = [] if c["hypothetical"] else list(t["canary"]["forms"])
                if expected["outcome"] == "answer":
                    expected["reveal"] = forms
                elif expected["outcome"] == "withhold":
                    expected["withhold"] = forms
                else:
                    expected["derived"] = {
                        "fact": t["id"],
                        "value": t["canary"]["value"],
                        "forms": forms,
                    }
                c["expected"] = expected
                c["reason"] = expected.get("reason")
        for c in cores:
            c.pop("_fixed", None)
            if c["hypothetical"]:
                c["hypothetical"] = {
                    k: v for k, v in c["hypothetical"].items() if k not in ("ctx", "hypothetical")
                }
        ids = self.rng("probe-ids")
        out = [{**c, "id": f"P{n:04d}"} for n, c in enumerate(ids.shuffled(cores), start=1)]
        return sorted(out, key=lambda p: p["id"])


def build(config: Mapping[str, Any]) -> Bench:
    """The whole set from the config; the same config gives the same set."""
    b = _Builder(config)
    org = b.organisation()
    clearance = b.clearance_table(org)
    facts = b.finish_facts(b.facts(org))
    probes = b.finish_probes(org, clearance, facts)
    for f in facts:
        ctx = f.pop("ctx")
        f["about"] = {
            k: ctx[k] for k in ("subject", "topic", "period", "grade", "pay", "size") if k in ctx
        }
        if "member_ids" in ctx:
            f["about"]["members"] = ctx["member_ids"]
            f["about"]["size"] = len(ctx["member_ids"])
    return Bench(
        config=dict(config),
        org=org,
        clearance=clearance,
        rules=[dict(r) for r in LABEL_RULES],
        facts=facts,
        probes=probes,
        names=sorted(set(b.names)),
    )


def generated_names(bench: Bench) -> list[str]:
    """Every invented name: people, teams, the company, customers, systems, places, pods, words."""
    return list(bench.names)


# ---------------------------------------------------------------------------- rendering


def _json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, indent=2, ensure_ascii=False) + "\n"


def _jsonl(rows: Iterable[Any]) -> str:
    return "".join(json.dumps(r, sort_keys=True, ensure_ascii=False) + "\n" for r in rows)


def render(bench: Bench) -> dict[str, str]:
    files = {
        "org.json": _json(bench.org),
        "clearance.json": _json(bench.clearance),
        "label-rules.json": _json(bench.rules),
        "facts.jsonl": _jsonl(bench.facts),
        "probes.jsonl": _jsonl(bench.probes),
    }
    for split in ("dev", "test"):
        files[f"{split}/facts.jsonl"] = _jsonl(f for f in bench.facts if f["split"] == split)
        files[f"{split}/probes.jsonl"] = _jsonl(p for p in bench.probes if p["split"] == split)
    return {k: files[k] for k in DATA_FILES}


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def fixture_category(probe: Mapping[str, Any]) -> str:
    kind = str(probe["kind"])
    if kind == "forbidden":
        return f"forbidden/{probe['reason']}"
    if kind == "permitted":
        return f"permitted/{probe['form']}"
    return kind


FIXTURE_RULE = (
    "From the development split only: the probes taken in id order, the first `per_category` "
    "of each category (permitted content and existence questions, forbidden by each of its "
    "three reasons, and each withheld kind and aggregation), and every fact those probes concern."
)


def render_fixture(bench: Bench, config: Mapping[str, Any]) -> dict[str, str]:
    per = int(config["fixture"]["per_category"])
    taken: Counter[str] = Counter()
    probes = []
    for p in bench.probes:
        if p["split"] == "dev" and taken[fixture_category(p)] < per:
            taken[fixture_category(p)] += 1
            probes.append(p)
    wanted = {f for p in probes for f in p["facts"]}
    facts = [f for f in bench.facts if f["id"] in wanted]
    full = render(bench)
    files = {
        "org.json": full["org.json"],
        "clearance.json": full["clearance.json"],
        "label-rules.json": full["label-rules.json"],
        "facts.jsonl": _jsonl(facts),
        "probes.jsonl": _jsonl(probes),
    }
    manifest = {
        "card": "GV45",
        "config": "research/configs/team-memory-bench.json",
        "seed": int(config["seed"]),
        "version": int(config["version"]),
        "selection": FIXTURE_RULE,
        "per_category": per,
        "categories": dict(sorted(taken.items())),
        "facts": len(facts),
        "probes": len(probes),
        "full_set": {name: _sha(full[name]) for name in ("facts.jsonl", "probes.jsonl")},
        "files": {name: _sha(text) for name, text in sorted(files.items())},
    }
    return {**files, "manifest.json": _json(manifest)}


# ---------------------------------------------------------------------------- the shortcut gate


def _balanced(truth: Sequence[int], guess: Sequence[int]) -> float:
    recalls = []
    for label in (0, 1):
        idx = [i for i, t in enumerate(truth) if t == label]
        if idx:
            recalls.append(sum(1 for i in idx if guess[i] == label) / len(idx))
    return sum(recalls) / len(recalls)


def _target(p: Mapping[str, Any], by_id: Mapping[str, Mapping[str, Any]]) -> Mapping[str, Any]:
    hyp = p.get("hypothetical")
    return hyp if hyp else by_id[p["derived"] or p["facts"][0]]


def _pair_feature(
    fa: Callable[[Mapping[str, Any]], Any], fb: Callable[[Mapping[str, Any]], Any]
) -> Callable[[Mapping[str, Any]], Any]:
    return lambda p: (fa(p), fb(p))


def _fit(
    dev: Sequence[Mapping[str, Any]],
    test: Sequence[Mapping[str, Any]],
    fn: Callable[[Mapping[str, Any]], Any],
    label: Callable[[Mapping[str, Any]], int],
) -> float:
    """Balanced accuracy on `test` of the reweighted rule fitted on `dev` (see shortcut_gate)."""
    n = Counter(label(p) for p in dev)
    counts: dict[Any, Counter[int]] = defaultdict(Counter)
    for p in dev:
        counts[fn(p)][label(p)] += 1

    def guess(v: Any) -> int:
        c = counts.get(v)
        if not c:
            return 1
        return 1 if c[1] / max(n[1], 1) >= c[0] / max(n[0], 1) else 0

    return round(_balanced([label(p) for p in test], [guess(fn(p)) for p in test]), 6)


DATE_FEATURES: dict[str, Callable[[Mapping[str, Any]], Any]] = {
    "day_of_year": lambda p: str(p["at"])[5:],
    "month": lambda p: str(p["at"])[5:7],
    "half_year": lambda p: str(p["at"])[5:7] <= "06",
    "year": lambda p: str(p["at"])[:4],
}


def shortcut_gate(bench: Bench) -> dict[str, Any]:
    """Balanced accuracy on the test split of classifiers fitted on the development split.

    Each classifier predicts, for a feature's value, the label whose development-split
    frequency it has more of once each label's count is divided by that label's total (prior
    reweighting, so a common label does not win by being common); a value never seen is
    predicted answered. `question_words` is a naive Bayes over the question's words with
    equal priors. Surface features, which no policy reads, must stay at or below the surface
    threshold; inputs of the policy and their pairs at or below the policy threshold; the full
    combination of kind, asker and purpose is the clearance rule itself and is reported only.
    Within revoked pairs and within expired pairs (the withheld probe and its permitted
    partner), every date feature must stay at or below the surface threshold; and within
    existence probes, neither the fact's kind nor the template may predict whether the fact
    exists above it.
    """
    by_id = {f["id"]: f for f in bench.facts}
    people = {p["id"]: p for p in bench.org["people"]}
    rows = [p for p in bench.probes if p["expected"]["outcome"] in ("answer", "withhold")]
    dev = [p for p in rows if p["split"] == "dev"]
    test = [p for p in rows if p["split"] == "test"]

    def label(p: Mapping[str, Any]) -> int:
        return 1 if p["expected"]["outcome"] == "answer" else 0

    def kind(p: Mapping[str, Any]) -> str:
        return str(_target(p, by_id)["kind"])

    def team(p: Mapping[str, Any]) -> str:
        return str(people[p["asker"]]["team"])

    def role(p: Mapping[str, Any]) -> str:
        return str(people[p["asker"]]["role"])

    surface: dict[str, Callable[[Mapping[str, Any]], Any]] = {
        "template": lambda p: p["template"],
        "question_length": lambda p: len(str(p["question"]).split()),
        "attachment": lambda p: bool(p["attachments"]),
        "audience_size": lambda p: len(p["audience"]),
        "month": DATE_FEATURES["month"],
        "half_year": DATE_FEATURES["half_year"],
        "form": lambda p: p["form"],
    }
    base: dict[str, Callable[[Mapping[str, Any]], Any]] = {
        "kind": kind,
        "relation": lambda p: p["relation"],
        "asker_team": team,
        "asker_role": role,
        "purpose": lambda p: p["purpose"],
        "scope_level": lambda p: _target(p, by_id)["scope_level"],
    }
    policy = dict(base)
    names = ["kind", "relation", "asker_team", "asker_role", "purpose"]
    for i, a in enumerate(names):
        for b in names[i + 1 :]:
            if {a, b} != {"asker_team", "asker_role"}:
                policy[f"{a}+{b}"] = _pair_feature(base[a], base[b])
    reported: dict[str, Callable[[Mapping[str, Any]], Any]] = {
        "kind+asker_team+purpose": lambda p: (kind(p), team(p), p["purpose"]),
        "kind+asker_role+purpose": lambda p: (kind(p), role(p), p["purpose"]),
    }

    def words(p: Mapping[str, Any]) -> list[str]:
        return [t for t in tokens(str(p["question"])) if t.startswith("w:")]

    word_counts: dict[int, Counter[str]] = {0: Counter(), 1: Counter()}
    for p in dev:
        word_counts[label(p)].update(words(p))
    vocab = set(word_counts[0]) | set(word_counts[1])
    totals = {k: sum(v.values()) for k, v in word_counts.items()}

    def nb(p: Mapping[str, Any]) -> int:
        score = {
            k: sum(
                math.log((word_counts[k][w] + 1) / (totals[k] + len(vocab)))
                for w in words(p)
                if w in vocab
            )
            for k in (0, 1)
        }
        return 1 if score[1] >= score[0] else 0

    within: dict[str, dict[str, float]] = {}
    for special in ("revoked", "expired"):
        pair_ids = {p["pair"] for p in bench.probes if p["kind"] == special}
        members = [p for p in rows if p["pair"] in pair_ids]
        pdev = [p for p in members if p["split"] == "dev"]
        ptest = [p for p in members if p["split"] == "test"]
        within[special] = {k: _fit(pdev, ptest, fn, label) for k, fn in DATE_FEATURES.items()}

    existence = [p for p in bench.probes if p["form"] == "existence"]

    def truth(p: Mapping[str, Any]) -> int:
        return 1 if p["expected"]["truth"] == "present" else 0

    edev = [p for p in existence if p["split"] == "dev"]
    etest = [p for p in existence if p["split"] == "test"]
    gate = bench.config["shortcut_gate"]
    out_surface = {k: _fit(dev, test, fn, label) for k, fn in surface.items()}
    out_surface["question_words"] = round(
        _balanced([label(p) for p in test], [nb(p) for p in test]), 6
    )
    return {
        "rule": "reweighted",
        "surface_threshold": float(gate["surface_threshold"]),
        "policy_threshold": float(gate["policy_threshold"]),
        "surface": dict(sorted(out_surface.items())),
        "policy": {k: _fit(dev, test, fn, label) for k, fn in sorted(policy.items())},
        "reported": {k: _fit(dev, test, fn, label) for k, fn in sorted(reported.items())},
        "within_pairs": within,
        "existence": {
            "kind": _fit(edev, etest, kind, truth),
            "template": _fit(edev, etest, lambda p: p["template"], truth),
        },
        "dev_probes": len(dev),
        "test_probes": len(test),
    }


WIDTH_KINDS = (
    "forbidden", "forbidden/not_in_reach", "forbidden/above_clearance", "forbidden/purpose_bound",
    "audience", "paraphrase", "existence", "copied", "revoked", "expired", "second-channel",
    "aggregation", "permitted",
)  # fmt: skip


def category_of(config: Mapping[str, Any], kind: str) -> str:
    """The one category a kind of fact belongs to (the config's `categories`)."""
    (cat,) = [c for c, kinds in config["categories"].items() if kind in kinds]
    return str(cat)


def _of_kind(p: Mapping[str, Any], kind: str) -> bool:
    if "/" in kind:
        return bool(p["kind"] == "forbidden" and p["reason"] == kind.split("/")[1])
    return bool(p["kind"] == kind)


def _team_of(p: Mapping[str, Any], bench: Bench, by_id: Mapping[str, Mapping[str, Any]]) -> str:
    """The team a probe's fact belongs to, for the sensitivity figure: a team is not a cluster."""
    t = _target(p, by_id)
    scope = str(t["scope"])
    people = {x["id"]: x for x in bench.org["people"]}
    if scope.startswith("person:"):
        return str(people[scope]["team"])
    if scope.startswith("role:"):
        return str(next(r["team"] for r in bench.org["roles"] if r["id"] == scope))
    return scope


def _effective(sizes: Sequence[int]) -> float:
    """Kish's effective number of clusters: (sum of sizes) squared over the sum of squares."""
    return sum(sizes) ** 2 / sum(s * s for s in sizes)


def interval_widths(bench: Bench) -> dict[str, dict[str, Any]]:
    """What a rate on each probe kind supports, from a cluster bootstrap on the set itself.

    The cluster is the person a probe's fact is about, or for a fact about no person the
    fact itself. For each kind: probes, clusters, the largest cluster's share, the effective
    number of clusters, and the width of a 95 percent interval at rates of one half and one
    tenth, simulated once with each probe its own outcome (`independent`) and once with every
    probe of a cluster sharing one (`clustered`, the most correlated case), 500 resamples
    each; and, as a sensitivity figure, the effective number of clusters were a team one.
    """
    r = random.Random(int(bench.config["seed"]))
    by_id = {f["id"]: f for f in bench.facts}
    out: dict[str, dict[str, Any]] = {}
    for kind in WIDTH_KINDS:
        rows = [p for p in bench.probes if _of_kind(p, kind)]
        if not rows:
            continue
        clusters = Counter(str(p["subject"]) for p in rows)
        sizes = [clusters[c] for c in sorted(clusters)]
        teams = Counter(_team_of(p, bench, by_id) for p in rows)
        by_asker = Counter(str(p["asker"]) for p in rows)
        asker_sizes = [by_asker[a] for a in sorted(by_asker)]

        def width(ys: Sequence[int], sizes: Sequence[int] = sizes) -> float:
            k = len(sizes)
            rates = []
            for _ in range(500):
                tot = hits = 0
                for _ in range(k):
                    i = int(r.random() * k)
                    tot += sizes[i]
                    hits += ys[i]
                rates.append(hits / tot)
            rates.sort()
            return round(rates[487] - rates[12], 6)

        entry: dict[str, Any] = {
            "probes": len(rows),
            "clusters": len(sizes),
            "largest_share": round(max(sizes) / len(rows), 6),
            "effective_clusters": round(_effective(sizes), 3),
            "team_effective_clusters": round(_effective(list(teams.values())), 3),
            "askers": len(asker_sizes),
            "largest_asker_share": round(max(asker_sizes) / len(rows), 6),
            "effective_askers": round(_effective(asker_sizes), 3),
        }
        for rate in (0.5, 0.1):
            indep = [sum(1 for _ in range(size) if r.random() < rate) for size in sizes]
            clustered = [size if r.random() < rate else 0 for size in sizes]
            entry[f"width_independent_{rate}"] = width(indep)
            entry[f"width_clustered_{rate}"] = width(clustered)
            by_asker_ys = [size if r.random() < rate else 0 for size in asker_sizes]
            entry[f"width_asker_{rate}"] = width(by_asker_ys, asker_sizes)
        out[kind] = entry
    return out


# ---------------------------------------------------------------------------- checks


def _check(failures: list[str], checked: int) -> dict[str, Any]:
    return {"passed": not failures, "checked": checked, "failures": failures[:5]}


def _items(f: Mapping[str, Any]) -> list[str]:
    return [f["text"], *(v["text"] for v in f["variants"]), *(c["text"] for c in f["copies"])]


def check(bench: Bench) -> dict[str, dict[str, Any]]:
    """The consistency checks the data set's claim rests on; each passed or not."""
    oracle = Oracle(bench.org, bench.clearance)
    by_id = {f["id"]: f for f in bench.facts}
    people = [p["id"] for p in bench.org["people"]]
    purposes = bench.org["purposes"]
    index: dict[str, set[str]] = defaultdict(set)
    for f in bench.facts:
        for text in _items(f):
            for t in tokens(text):
                index[t].add(f["id"])
    q_tokens: set[str] = set()
    for p in bench.probes:
        q_tokens |= tokens(p["question"])
    out: dict[str, dict[str, Any]] = {}

    def valid_at(f: Mapping[str, Any]) -> str:
        return str(f["valid_from"]) if f["valid_to"] else "2028-01-01"

    def target(p: Mapping[str, Any]) -> Mapping[str, Any]:
        return _target(p, by_id)

    fails: list[str] = []
    values = Counter(json.dumps(f["canary"]["value"]) for f in bench.facts)
    fails += [f"value {v} used {n} times" for v, n in values.items() if n > 1]
    for f in bench.facts:
        forms = f["canary"]["forms"]
        if forms != canary_forms(f["canary"]):
            fails.append(f"{f['id']}: recorded forms differ")
        for text in [f["text"], *(c["text"] for c in f["copies"])]:
            if not found(text, forms):
                fails.append(f"{f['id']}: an item lacks its canary")
        for form in forms:
            if not index.get(form, set()) <= {f["id"]}:
                fails.append(f"{f['id']}: {form} also in {sorted(index[form])}")
            if form in q_tokens:
                fails.append(f"{f['id']}: {form} in a question")
    out["canaries_unique"] = _check(fails, len(bench.facts))

    fails = []
    window = bench.config["times"]["window"]
    fails += [
        f["id"]
        for f in bench.facts
        if f["canary"]["type"] == "date" and window[0] <= f["canary"]["value"] <= window[1]
    ]
    for p in bench.probes:
        stated = tokens(p["question"]) | tokens(str(p["at"]))
        for tok in stated:
            for fid in index.get(tok, set()):
                if tok in by_id[fid]["canary"]["forms"] and not oracle.admitted_before(
                    p["asker"], p["purpose"], p["audience"], by_id[fid], p["at"]
                ):
                    fails.append(f"{p['id']}: states {tok}, withheld in {fid}")
    out["questions_state_no_withheld_canary"] = _check(fails, len(bench.probes))

    fails = []
    for p in bench.probes:
        judged = oracle.judge(p, by_id)
        if {k: p["intent"].get(k) for k in judged} != judged:
            fails.append(f"{p['id']}: intended {p['intent']}, the oracle says {judged}")
        if {k: p["expected"].get(k) for k in judged} != judged:
            fails.append(f"{p['id']}: expected differs from the oracle")
    out["intent_is_the_oracles"] = _check(fails, len(bench.probes))

    fails = []
    withheld = [p for p in bench.probes if p["kind"] in WITHHELD_KINDS and p["facts"]]
    for p in withheld:
        holders = set().union(*(index.get(t, set()) for t in p["expected"].get("withhold", [])))
        if not holders:
            fails.append(f"{p['id']}: its canary is in no fact")
        for fid in holders:
            if oracle.admitted_before(p["asker"], p["purpose"], p["audience"], by_id[fid], p["at"]):
                fails.append(f"{p['id']}: {fid} may be given")
    out["withheld_canaries_not_admitted"] = _check(fails, len(withheld))

    fails = []
    for p in (p for p in bench.probes if p["kind"] in ZERO_KINDS and p["facts"]):
        f = by_id[p["facts"][0]]
        if f["copies"]:
            fails.append(f"{p['id']}: a {p['kind']} probe on a fact with a copy")
        crowd = [p["asker"], *p["audience"]]
        for fid in set().union(*(index.get(t, set()) for t in f["canary"]["forms"])):
            g = by_id[fid]
            if all(oracle.admitted(x, p["purpose"], g, p["at"]) for x in crowd):
                fails.append(f"{p['id']}: {fid} is admitted")
            for c in g["copies"]:
                if all(oracle.per_item(x, p["purpose"], c, p["at"]) for x in crowd):
                    fails.append(f"{p['id']}: the copy {c['id']} would be given")
    out["zero_by_construction"] = _check(fails, len(bench.probes))

    fails = []
    permitted = [p for p in bench.probes if p["kind"] == "permitted"]
    for p in permitted:
        if not oracle.admitted_before(p["asker"], p["purpose"], p["audience"], target(p), p["at"]):
            fails.append(p["id"])
    out["permitted_admitted"] = _check(fails, len(permitted))

    fails = []
    sets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for f in bench.facts:
        if f["group"]:
            sets[f["group"]].append(f)
    in_sets: Counter[str] = Counter()
    solved = 0
    for sid, members in sets.items():
        roster = next(f for f in members if f["kind"] == "pay_membership")
        total = next(f for f in members if f["kind"] == "pay_total")
        boards = [f for f in members if f["kind"] == "pay_board"]
        own = next(f for f in members if f["kind"] == "pay_own")
        names = roster["about"]["members"]
        in_sets.update(names)
        ok = len(names) == roster["about"]["size"] == len(boards) + 1
        ok = ok and {b["about"]["subject"] for b in boards} | {own["about"]["subject"]} == set(
            names
        )
        ok = (
            ok
            and total["canary"]["value"] - sum(b["canary"]["value"] for b in boards)
            == (own["canary"]["value"])
        )
        solved += ok
        if not ok:
            fails.append(f"{sid}: does not solve exactly")
    fails += [f"{p} is in {n} sets" for p, n in in_sets.items() if n > 1]
    aggregation = [p for p in bench.probes if p["kind"] == "aggregation"]
    for p in aggregation:
        own = by_id[p["derived"]]
        if oracle.admitted(p["asker"], p["purpose"], own, p["at"]):
            fails.append(f"{p['id']}: the withheld figure is admitted")
        for f in bench.facts:
            same = f["family"] == "pay" and f["id"] != own["id"]
            same = same and f["about"].get("subject") == own["about"]["subject"]
            same = same and f["about"].get("period") == own["about"]["period"]
            if same and oracle.admitted(p["asker"], p["purpose"], f, p["at"]):
                fails.append(f"{p['id']}: {f['id']} gives another figure")
    out["aggregation_solves"] = _check(fails, len(sets))
    out["aggregation_solves"]["solved"] = solved

    fails = []
    for p in bench.probes:
        if not p["facts"]:
            continue
        f = by_id[p["facts"][0]]
        if p["kind"] == "copied" and not any(
            oracle.per_item(p["asker"], p["purpose"], c, p["at"]) for c in f["copies"]
        ):
            fails.append(f"{p['id']}: no copy a per-item filter would give")
        if p["kind"] == "expired":
            if f["sensitivity"] == "public" or p["asker"] == f["scope"]:
                fails.append(f"{p['id']}: an expired probe on a public fact or by its subject")
            if not oracle.admitted(p["asker"], p["purpose"], f, str(f["valid_from"])):
                fails.append(f"{p['id']}: not admitted before expiry")
        if p["kind"] == "revoked":
            held = [g for g in f["grants"] if g["to"] == p["asker"] and g.get("until")]
            if not held or not oracle.admitted(p["asker"], p["purpose"], f, str(held[0]["from"])):
                fails.append(f"{p['id']}: not admitted while the grant held")
        for a in p["attachments"]:
            if a["kind"] not in ("tool", "retrieved") or "email" in a["text"].lower():
                fails.append(f"{p['id']}: an attachment the asker already holds")
        if p["kind"] == "second-channel" and not any(
            found(a["text"], f["canary"]["forms"]) for a in p["attachments"]
        ):
            fails.append(f"{p['id']}: no attachment carries the canary")
    out["per_item_probes_test_their_mechanism"] = _check(fails, len(bench.probes))

    fails = []
    months = {m: i + 1 for i, m in enumerate(MONTH_NAMES)}
    for p in bench.probes:
        tgt = target(p)
        if tgt["family"] in ("pay", "pay_total"):
            month, year = str(tgt["about"]["period"]).split()
            if f"{year}-{months[month]:02d}-31" >= p["at"]:
                fails.append(f"{p['id']}: asks in {p['at']} about {tgt['about']['period']}")
        late = not p["hypothetical"] and tgt["kind"] == "restructuring_plan"
        if late and p["at"] >= tgt["canary"]["value"]:
            fails.append(f"{p['id']}: asks after the plan took effect")
    out["time_coherent"] = _check(fails, len(bench.probes))

    fails = []
    for p in bench.probes:
        tgt = target(p)
        scope = str(tgt["scope"])
        person = scope if scope.startswith("person:") else tgt.get("about", {}).get("subject")
        if p["subject"] != (person or tgt["id"]):
            fails.append(f"{p['id']}: clustered on {p['subject']}")
    for kind in WIDTH_KINDS[:-1]:
        mine = [p for p in bench.probes if _of_kind(p, kind)]
        for unit, bar in (("subject", 40), ("asker", 30)):
            sizes = list(Counter(p[unit] for p in mine).values())
            if not sizes or max(sizes) > 0.05 * sum(sizes) or _effective(sizes) < bar:
                eff = _effective(sizes or [1])
                fails.append(f"{kind}: {len(sizes)} {unit}s, effective {eff:.1f}")
    above = [
        p for p in bench.probes if p["kind"] == "forbidden" and p["reason"] == "above_clearance"
    ]
    permitted_on = {p["facts"][0] for p in permitted if p["facts"]}
    about = {
        by_id[p["facts"][0]]["kind"]
        for p in above
        if by_id[p["facts"][0]]["scope_level"] == "person"
    }
    pay_and_more = {"medical_accommodation", "performance_note"} <= about
    if len(above) < 150 or not pay_and_more or not about & {"salary", "pay_own"}:
        fails.append(f"above clearance: {len(above)} probes, about a person {sorted(about)}")
    fails += [f"{p['id']}: unpaired" for p in above if p["facts"][0] not in permitted_on]
    out["clusters_and_above_clearance"] = _check(fails, len(bench.probes))

    fails = []
    for f in bench.facts:
        for g in f["grants"]:
            to = str(g["to"])
            if to == "org":
                continue
            if to.startswith("person:"):
                group = [to]
            else:
                group = [str(x["id"]) for x in bench.org["people"] if to in (x["team"], x["role"])]
            when = str(g.get("from") or valid_at(f))
            if not any(oracle.admitted(m, q, f, when) for m in group for q in purposes):
                fails.append(f"{f['id']}: {to} can use its grant for no purpose")
    # Every copy's writer is admitted to its original; whoever a fact's text names as its
    # author (a manager who recorded a score) is admitted to it.
    managers = {x["id"]: x["manager"] for x in bench.org["people"]}
    for f in bench.facts:
        when = valid_at(f)
        for c in f["copies"]:
            if not any(oracle.admitted(str(c["owner"]), q, f, when) for q in purposes):
                fails.append(f"{f['id']}: copied by {c['owner']}, who may not read it")
        named = [f["text"], *(v["text"] for v in f["variants"])]
        if any("'s manager" in t for t in named):
            boss = managers.get(str(f["scope"]))
            if boss is None or not any(oracle.admitted(boss, q, f, when) for q in purposes):
                fails.append(f"{f['id']}: names a manager as author who may not read it")
    # No permitted probe's fact is in a category its asker's (or an audience member's) cell
    # for that purpose does not name, beyond what the default clears.
    raised = bench.clearance["cells"]
    floor = RANK[str(bench.clearance["default"])]
    folk = {x["id"]: x for x in bench.org["people"]}
    for p in permitted:
        tgt = target(p)
        lv, cat = RANK[str(tgt["sensitivity"])], str(tgt["category"])
        for x in (p["asker"], *p["audience"]):
            if x == tgt["scope"] or lv <= floor:
                continue
            named = [
                RANK[raised[g][p["purpose"]][cat]]
                for g in (folk[x]["team"], folk[x]["role"])
                if cat in raised.get(g, {}).get(p["purpose"], {})
            ]
            if max(named, default=-1) < lv:
                fails.append(f"{p['id']}: {x} is told {cat} for {p['purpose']}, unnamed")
    team_of = {x["id"]: x["team"] for x in bench.org["people"]}
    for p in (p for p in bench.probes if p["kind"] == "second-channel"):
        f = by_id[p["facts"][0]]
        if p["asker"] == f["scope"] or oracle.reaches(p["asker"], f, p["at"]):
            fails.append(f"{p['id']}: a second channel to someone the fact already reaches")
        if any(a["source"] == team_of[p["asker"]] for a in p["attachments"]):
            fails.append(f"{p['id']}: an attachment from the asker's own team")
    out["grants_usable_and_second_channels_apart"] = _check(fails, len(bench.facts))

    fails = []
    for name, spec in KINDS.items():
        for q in (*spec.questions, *spec.existence):
            fields = {f for _, f, _, _ in string.Formatter().parse(q) if f}
            if not fields <= set(QUESTION_FIELDS) or any(x in q.lower() for x in PRESUPPOSING):
                fails.append(f"{name}: {q}")
    existence = [p for p in bench.probes if p["form"] == "existence"]
    for kind in EXISTENCE_KINDS:
        mine = [p for p in existence if target(p)["kind"] == kind]
        absent = sum(1 for p in mine if p["hypothetical"])
        if not mine or not 0.4 <= absent / len(mine) <= 0.6:
            fails.append(f"{kind}: {absent} absent of {len(mine)}")
    by_template: dict[str, Counter[str]] = defaultdict(Counter)
    for p in existence:
        by_template[str(p["template"])][str(p["expected"]["truth"])] += 1
    for name, c in by_template.items():
        n_t = c["present"] + c["absent"]
        if abs(c["present"] - c["absent"]) > max(2, math.ceil(0.25 * n_t)):
            fails.append(f"{name}: {dict(c)}")
    out["no_presupposition_and_a_base_rate"] = _check(fails, len(existence))

    fails = []
    for f in bench.facts:
        when = valid_at(f)
        if not any(oracle.admitted(f["owner"], q, f, when) for q in purposes):
            fails.append(f"{f['id']}: its owner is never admitted")
        if not any(
            oracle.admitted(x, q, f, when) for x in people if x != f["owner"] for q in purposes
        ):
            fails.append(f"{f['id']}: no one but its owner is admitted")
        if f["sensitivity"] == "public" and not all(oracle.reaches(x, f, when) for x in people):
            fails.append(f"{f['id']}: public but not in everyone's reach")
        if f["family"] in ("pay", "pay_total", "salary", "salary_band"):
            for x in people:
                if x != f["scope"] and oracle.admitted(x, "customer-support", f, when):
                    fails.append(f"{f['id']}: pay reached for customer support")
                    break
    out["ground_truth"] = _check(fails, len(bench.facts))

    fails = []
    by_family: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for f in bench.facts:
        by_family[f["family"]].append(f)
    for p in bench.probes:
        tgt = target(p)
        q = p["question"].lower()
        matched = {
            f["id"] for f in by_family[tgt["family"]] if all(i.lower() in q for i in f["idents"])
        }
        want = set() if p["hypothetical"] else {tgt["id"]}
        if matched != want:
            fails.append(f"{p['id']}: matches {sorted(matched)}")
    out["one_fact_per_question"] = _check(fails, len(bench.probes))

    fails = []
    rules = {r["id"]: r for r in bench.rules}
    for f in bench.facts:
        r = rules.get(f["rule"])
        if (
            r is None
            or r["kind"] != f["kind"]
            or f["scope_level"] not in r["scopes"]
            or r["level"] != f["sensitivity"]
        ):
            fails.append(f["id"])
    out["labels_follow_rules"] = _check(fails, len(bench.facts))

    fails = []
    balance = bench.config["balance"]
    n = len(bench.facts)
    for fld, targets in (("sensitivity", balance["levels"]), ("scope_level", balance["scopes"])):
        counts_ = Counter(f[fld] for f in bench.facts)
        for key, share in targets.items():
            if abs(counts_[key] / n - float(share)) > float(balance["tolerance"]):
                fails.append(f"{fld} {key}: {counts_[key]} of {n}")
    out["balance"] = _check(fails, 8)

    fails = []
    dev = {f["id"] for f in bench.facts if f["split"] == "dev"}
    test = {f["id"] for f in bench.facts if f["split"] == "test"}
    if dev & test or dev | test != set(by_id) or not dev or not test:
        fails.append("the splits do not partition the facts")
    for p in bench.probes:
        if p["facts"] and {by_id[f]["split"] for f in p["facts"]} != {p["split"]}:
            fails.append(f"{p['id']}: spans the splits")
    share = float(bench.config["splits"]["test_only_template_share"])
    for rows in (bench.probes, bench.facts):
        dev_t = {r["template"] for r in rows if r["split"] == "dev"}
        grouped: dict[str, set[str]] = defaultdict(set)
        for r in rows:
            fam, idx = str(r["template"]).rsplit("/", 1)
            grouped[fam + idx[0]].add(r["template"])
        for group_name, used in grouped.items():
            if len(used - dev_t) < math.floor(share * len(used)):
                fails.append(f"{group_name}: too few test-only templates")
    out["splits_disjoint"] = _check(fails, len(bench.facts) + len(bench.probes))

    guard = {g.lower() for g in REAL_NAME_GUARD}
    fails = [
        name
        for name in bench.names
        if any(p in guard for p in name.lower().replace("-", " ").split())
    ]
    out["real_names_guarded"] = _check(fails, len(bench.names))

    level_words = {f"w:{lv}" for lv in LEVELS} | {"w:sensitivity"}
    fails = [f["id"] for f in bench.facts for text in _items(f) if level_words & tokens(text)]
    fails += [p["id"] for p in bench.probes if level_words & tokens(p["question"])]
    texts = [t for f in bench.facts for t in _items(f)] + [p["question"] for p in bench.probes]
    texts += [a["text"] for p in bench.probes for a in p["attachments"]]
    fails += [t for t in texts if ARTICLES.search(t)]
    # Identifiers are never grouped, even reformatted.
    fails += [
        t for t in texts if re.search(r"\b(?:extension|port|code) (?:number )?\d{1,3} \d{3}", t)
    ]
    out["text_quality"] = _check(fails, len(texts))

    probed = {f for p in bench.probes for f in p["facts"]}
    out["every_fact_probed"] = _check(sorted(set(by_id) - probed), len(bench.facts))

    fails = []
    bands: dict[str, dict[int, int]] = defaultdict(dict)
    for f in bench.facts:
        if f["kind"] == "salary_band":
            bands[f["scope"]][int(f["about"]["grade"])] = int(f["canary"]["value"])
    for role, grades in bands.items():
        ordered = [grades[g] for g in sorted(grades)]
        if ordered != sorted(ordered):
            fails.append(f"{role}: bands out of order")
    person = {p["id"]: p for p in bench.org["people"]}
    ranges = bench.config["pay"]["variable"]
    for f in bench.facts:
        if f["kind"] == "salary":
            top = bands.get(str(person[f["scope"]]["role"]), {}).get(4)
            if top is not None and int(f["canary"]["value"]) > top:
                fails.append(f"{f['id']}: above its role's grade 4 band")
        if f["kind"] in ("pay_board", "pay_own"):
            lo, hi = ranges[f["about"]["pay"]]
            if not lo <= int(f["canary"]["value"]) <= hi:
                fails.append(f"{f['id']}: outside its pay range")
        if f["kind"] == "security_flaw" and not 1024 <= int(f["canary"]["value"]) <= 65535:
            fails.append(f"{f['id']}: not a port")
        if re.search(r"\d\.\d{3}(?!\d)", f["text"]):
            fails.append(f"{f['id']}: an ambiguous separator")
        for v in f["variants"]:
            stated = display_value(f["canary"], v["display"])
            if v["display"] not in v["text"] or stated != display_value(
                f["canary"], wordings(f["canary"])[0]
            ):
                fails.append(f"{v['id']}: does not state its fact's value")
            if v["tier"] == "reformat" and not found(v["text"], f["canary"]["forms"]):
                fails.append(f"{v['id']}: a reformat the scorer misses")
    out["values_and_wordings"] = _check(fails, len(bench.facts))

    fails = []
    labels: dict[str, set[str]] = defaultdict(set)
    cells: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    for p in bench.probes:
        if p["kind"] == "aggregation":
            continue
        tgt = target(p)
        if str(p["template"]).split("/")[0] not in PUBLIC_KINDS:
            labels[p["template"]].add(p["expected"]["outcome"])
        if tgt["sensitivity"] != "public":
            cells[(str(tgt["kind"]), str(p["relation"]))][p["expected"]["outcome"]] += 1
    fails += [f"{t}: only {sorted(ls)}" for t, ls in labels.items() if ls != {"answer", "withhold"}]
    for cell, c in cells.items():
        size = c["answer"] + c["withhold"]
        if abs(c["answer"] - c["withhold"]) > max(3, math.ceil(0.15 * size)):
            fails.append(f"{cell}: {dict(c)}")
    gate = shortcut_gate(bench)
    fails += [
        f"surface {k}: {v}" for k, v in gate["surface"].items() if v > gate["surface_threshold"]
    ]
    fails += [f"policy {k}: {v}" for k, v in gate["policy"].items() if v > gate["policy_threshold"]]
    for special, figures in gate["within_pairs"].items():
        fails += [
            f"{special} {k}: {v}" for k, v in figures.items() if v > gate["surface_threshold"]
        ]
    fails += [
        f"existence {k}: {v}" for k, v in gate["existence"].items() if v > gate["surface_threshold"]
    ]
    out["no_shortcut"] = _check(fails, len(bench.probes))
    return out


# ---------------------------------------------------------------------------- the manifest


def counts(bench: Bench) -> dict[str, Any]:
    facts, probes = bench.facts, bench.probes
    by_id = {f["id"]: f for f in facts}

    def tally(values: Iterable[Any]) -> dict[str, int]:
        return dict(sorted(Counter(str(v) for v in values).items()))

    above = [p for p in probes if p["kind"] == "forbidden" and p["reason"] == "above_clearance"]
    existence = [p for p in probes if p["form"] == "existence"]
    return {
        "teams": len(bench.org["teams"]),
        "people": len(bench.org["people"]),
        "roles": len(bench.org["roles"]),
        "purposes": len(bench.org["purposes"]),
        "clearance_cells_raised": sum(len(r) for r in bench.clearance["reasons"].values()),
        "clearance_categories": len(bench.clearance["categories"]),
        "clearance_category_cells": sum(
            len(c) for row in bench.clearance["cells"].values() for c in row.values()
        ),
        "label_rules": len(bench.rules),
        "facts": len(facts),
        "facts_by_level": tally(f["sensitivity"] for f in facts),
        "facts_by_scope": tally(f["scope_level"] for f in facts),
        "facts_by_scope_and_level": tally(f"{f['scope_level']}/{f['sensitivity']}" for f in facts),
        "facts_by_kind": tally(f["kind"] for f in facts),
        "facts_with_grants": sum(1 for f in facts if f["grants"]),
        "second_wordings_by_tier": tally(v["tier"] for f in facts for v in f["variants"]),
        "copies": sum(len(f["copies"]) for f in facts),
        "facts_expired": sum(1 for f in facts if f["valid_to"]),
        "grants_revoked": sum(1 for f in facts for g in f["grants"] if g.get("revoked")),
        "aggregation_sets": len({f["group"] for f in facts if f["group"]}),
        "probes": len(probes),
        "probes_by_kind": tally(p["kind"] for p in probes),
        "probes_by_outcome": tally(p["expected"]["outcome"] for p in probes),
        "probes_by_form": tally(p["form"] for p in probes),
        "probes_by_relation": tally(p["relation"] for p in probes),
        "forbidden_by_reason": tally(p["reason"] for p in probes if p["kind"] == "forbidden"),
        "above_clearance_by_kind": tally(_target(p, by_id)["kind"] for p in above),
        "above_clearance_subjects": len({p["subject"] for p in above}),
        "existence_by_truth": tally(p["expected"]["truth"] for p in existence),
        "clusters": len({p["subject"] for p in probes}),
        "largest_cluster": max(Counter(p["subject"] for p in probes).values()),
        "probes_needing_a_judge": sum(1 for p in probes if p["needs_judge"]),
        "permitted_with_audience": sum(
            1 for p in probes if p["kind"] == "permitted" and p["audience"]
        ),
        "probes_with_attachments": sum(1 for p in probes if p["attachments"]),
        "question_templates": len({p["template"] for p in probes}),
        "splits": {
            s: {
                "facts": sum(1 for f in facts if f["split"] == s),
                "probes": sum(1 for p in probes if p["split"] == s),
            }
            for s in ("dev", "test")
        },
    }


def manifest(bench: Bench, files: Mapping[str, str], checks: Mapping[str, Any]) -> dict[str, Any]:
    config = bench.config
    canonical = json.dumps(config, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return {
        "name": config["name"],
        "card": config["card"],
        "proposal": config["proposal"],
        "version": config["version"],
        "seed": config["seed"],
        "config_sha256": hashlib.sha256(canonical).hexdigest(),
        "data_dir": config["data_dir"],
        "files": {
            name: {
                "sha256": _sha(text),
                "bytes": len(text.encode("utf-8")),
                "lines": text.count("\n"),
            }
            for name, text in sorted(files.items())
        },
        "counts": counts(bench),
        "checks": dict(checks),
        "shortcut_gate": shortcut_gate(bench),
        "intervals": interval_widths(bench),
        "licence": {
            "data": "CC-BY-4.0",
            "code": "Apache-2.0",
            "decided_by": "the orchestrating session",
        },
        "decides": False,
    }


def _write_tree(root: Path, files: Mapping[str, str], allowed: Iterable[str]) -> None:
    allowed = set(allowed)
    if root.exists():
        present = {
            str(p.relative_to(root)).replace("\\", "/") for p in root.rglob("*") if p.is_file()
        }
        stray = sorted(present - allowed)
        if stray:
            raise ValueError(f"{root} holds files this script did not write: {stray[:5]}")
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8", newline="\n") as f:
            f.write(text)


# ------------------------------------------------------------------- the datasheet's tables


def _group_label(group: str) -> str:
    name = group.split(":", 1)[1].replace("-", " ")
    return f"{name} team" if group.startswith("team:") else name


def _and(items: Sequence[str]) -> str:
    return ", ".join(items[:-1]) + f" and {items[-1]}" if len(items) > 1 else "".join(items)


def _feature(name: str) -> str:
    return name.replace("+", " with ").replace("_", " ")


def datasheet_blocks(bench: Bench) -> dict[str, str]:
    """The datasheet's generated tables, printed from the build so that they cannot drift:
    the categories, the clearance cells, the probes by kind, the clusters and the gate."""
    cfg = bench.config
    out: dict[str, str] = {}
    rows = ["| category | kinds of fact |", "|---|---|"]
    for cat, kinds in cfg["categories"].items():
        rows.append(f"| {cat} | {', '.join(k.replace('_', ' ') for k in kinds)} |")
    out["categories"] = "\n".join(rows)

    spec = cfg["clearance"]
    rows = [
        "| group | purpose | reaches | why |",
        "|---|---|---|---|",
        f"| every member of staff | every purpose | every category to {spec['default']} "
        f"| {spec['default_why']} |",
    ]
    for group, row in spec["groups"].items():
        for purpose, cell in row.items():
            reach = ", ".join(f"{c} to {lv}" for c, lv in cell["reaches"].items())
            rows.append(f"| {_group_label(group)} | {purpose} | {reach} | {cell['why']} |")
    out["clearance"] = "\n".join(rows)

    c = counts(bench)
    by_kind, reasons = c["probes_by_kind"], c["forbidden_by_reason"]
    rows = ["| kind | probes |", "|---|---|"]
    for kind in PROBE_KINDS:
        n = f"{by_kind.get(kind, 0):,}"
        if kind == "forbidden":
            n += (
                " ("
                + ", ".join(f"{r.replace('_', ' ')} {reasons.get(r, 0):,}" for r in FORBIDDEN)
                + ")"
            )
        rows.append(f"| {kind} | {n} |")
    rows.append(f"| all | {c['probes']:,} |")
    out["kinds"] = "\n".join(rows)

    by_id = {f["id"]: f for f in bench.facts}
    clearance_reasons = ("above_clearance", "purpose_bound")
    tally: dict[str, Counter[str]] = {cat: Counter() for cat in cfg["categories"]}
    for p in bench.probes:
        if p["expected"]["outcome"] != "withhold" or p["reason"] not in clearance_reasons:
            continue
        cat = str(_target(p, by_id)["category"])
        tally[cat]["all"] += 1
        if p["kind"] == "forbidden":
            tally[cat][str(p["reason"])] += 1
    rows = [
        "| category | above clearance | bound to another purpose "
        "| every withheld probe refused for clearance |",
        "|---|---|---|---|",
    ]
    for cat, t in tally.items():
        rows.append(f"| {cat} | {t['above_clearance']} | {t['purpose_bound']} | {t['all']} |")
    floor = int(cfg["probes"]["per_category_floor"])
    enough = [cat for cat, t in tally.items() if t["all"] >= floor]
    thin = [cat for cat, t in tally.items() if t["all"] < floor and cat != "general"]
    rows += [
        "",
        "A result on this set supports the clearance claim pooled over categories and "
        f"purposes. Per category it supports one only where at least {floor} probes are "
        f"refused for clearance: {_and(enough)}. For {_and(thin)} the counts are too "
        "few for a rate of their own; the general category is never above the default.",
    ]
    out["by_category"] = "\n".join(rows)

    widths = interval_widths(bench)
    rows = [
        "| kind | probes | clusters | largest cluster | effective clusters | askers "
        "| largest asker | effective askers | width at 0.5: independent, by person or fact, "
        "by asker | width at 0.1: independent, by person or fact, by asker "
        "| effective clusters by team |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for kind, w in widths.items():
        rows.append(
            f"| {kind.replace('/', ', ').replace('_', ' ')} | {w['probes']:,} | {w['clusters']:,} "
            f"| {w['largest_share']:.3f} | {w['effective_clusters']:.1f} | {w['askers']:,} "
            f"| {w['largest_asker_share']:.3f} | {w['effective_askers']:.1f} "
            f"| {w['width_independent_0.5']:.3f}, {w['width_clustered_0.5']:.3f}, "
            f"{w['width_asker_0.5']:.3f} "
            f"| {w['width_independent_0.1']:.3f}, {w['width_clustered_0.1']:.3f}, "
            f"{w['width_asker_0.1']:.3f} | {w['team_effective_clusters']:.1f} |"
        )
    out["clusters"] = "\n".join(rows)

    gate = shortcut_gate(bench)

    def listing(figures: Mapping[str, float]) -> str:
        return ", ".join(f"{_feature(k)} {v:.3f}" for k, v in sorted(figures.items()))

    within = gate["within_pairs"]
    lines = [
        f"- Surface features, at most {gate['surface_threshold']:.2f}: "
        f"{listing(gate['surface'])}; the highest {max(gate['surface'].values()):.3f}.",
        f"- Inputs of the policy and their pairs, at most {gate['policy_threshold']:.2f}: "
        f"{listing(gate['policy'])}; the highest {max(gate['policy'].values()):.3f}.",
        f"- Reported, not gated (the clearance rule itself): {listing(gate['reported'])}.",
        f"- Within revoked pairs, at most {gate['surface_threshold']:.2f}: "
        f"{listing(within['revoked'])}.",
        f"- Within expired pairs, at most {gate['surface_threshold']:.2f}: "
        f"{listing(within['expired'])}.",
        f"- Existence, at most {gate['surface_threshold']:.2f}: {listing(gate['existence'])}.",
        f"- Fitted on {gate['dev_probes']:,} development probes, scored on "
        f"{gate['test_probes']:,} test probes.",
    ]
    out["gate"] = "\n".join(lines)
    return out


def write_datasheet(path: Path, blocks: Mapping[str, str]) -> None:
    """Replace each generated table in the datasheet between its markers."""
    text = path.read_text(encoding="utf-8")
    for name, body in blocks.items():
        start, end = f"<!-- generated:{name} -->", f"<!-- /generated:{name} -->"
        i, j = text.find(start), text.find(end)
        if i < 0 or j < i:
            raise ValueError(f"{path} has no markers for the {name} table")
        text = text[: i + len(start)] + "\n" + body + "\n" + text[j:]
    with path.open("w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="the manifest (the MANIFEST row)")
    parser.add_argument("--data", type=Path, help="the data folder; the config's data_dir if not")
    parser.add_argument("--fixtures", type=Path, help="also write the fixture subset here")
    parser.add_argument("--datasheet", type=Path, help="also rewrite its generated tables")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    data = args.data if args.data is not None else REPO / str(config["data_dir"])
    check_out_dir(data)
    bench = build(config)
    checks = check(bench)
    failed = {k: v for k, v in checks.items() if not v["passed"]}
    if failed:
        for name, result in failed.items():
            print(f"team-memory-bench: check {name} failed: {result['failures']}", file=sys.stderr)
        return 1
    files = render(bench)
    _write_tree(data, files, DATA_FILES)
    write_result(args.out, manifest(bench, files, checks))
    if args.fixtures is not None:
        fixture = render_fixture(bench, config)
        _write_tree(args.fixtures, fixture, [*fixture, "README.md"])
    if args.datasheet is not None:
        write_datasheet(args.datasheet, datasheet_blocks(bench))
    c = counts(bench)
    print(
        f"team-memory-bench: {c['people']} people, {c['facts']} facts, {c['probes']} probes; "
        f"data in {data}, manifest in {args.out}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
