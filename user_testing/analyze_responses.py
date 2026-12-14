"""Summarise the FraudSignal user-testing responses for the final project documentation.

  1. In the responses Google Sheet: File → Download → Comma-separated values (the "Form Responses 1" tab).
  2. Save it as data_private/user_testing/responses.csv (git-ignored: raw answers never enter the repository).
  3. .venv/bin/python user_testing/analyze_responses.py [path/to/responses.csv]

Writes:
  validation/user_testing_summary.md          aggregate results only (counts, shares, means): safe to publish
  data_private/user_testing/comments.md       the open-ended answers, for you to read, anonymise and quote by hand

Nothing is invented: with no CSV, the script stops; every figure is computed from the file. Standard library only.
"""
import csv
import statistics
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data_private" / "user_testing" / "responses.csv"
OUT_PUBLIC = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "validation" / "user_testing_summary.md"
OUT_PRIVATE = Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT / "data_private" / "user_testing" / "comments.md"

TASK_Q, RATE_Q = "How did each task go?", "How much do you agree?"
OUTCOMES = ["Easily", "With some difficulty", "Could not do it", "Did not try"]
SINGLE = {"language": "Which language did you mainly use?", "device": "Which device did you use?", "role": "Which best describes you?"}
SCALES = {"Phone experience (1-5)": "If you used a phone", "Spanish quality (1-5)": "If you read the Spanish version", "Overall rating (1-5)": "Overall, how would you rate"}
OPEN = {"Most useful": "What was most useful?", "Confusing / to improve": "What was confusing", "Errors noticed": "Did you notice any errors"}


def en(s):
    """English half of a bilingual label ('Easily · Fácilmente' -> 'Easily')."""
    return s.split(" · ")[0].strip()


def bracket(h):
    return h[h.rindex("[") + 1:-1] if h.endswith("]") and "[" in h else h


def num(v):
    v = (v or "").strip()
    return int(v[0]) if v[:1].isdigit() else None


def main():
    if not SRC.exists():
        sys.exit(f"No responses file at {SRC}. Download the Sheet as CSV and save it there (see the top of this file).")
    rows = list(csv.DictReader(SRC.open(encoding="utf-8-sig")))
    if not rows:
        sys.exit("The responses file has no answers yet.")
    H = list(rows[0].keys())
    find = lambda prefix: [h for h in H if h.startswith(prefix)]
    n = len(rows)
    pct = lambda k: f"{k} ({k / n:.0%})"
    dates = sorted(datetime.strptime(r[H[0]][:10], "%m/%d/%Y") for r in rows if r[H[0]][:10].count("/") == 2) if H else []

    L = ["# FraudSignal user testing: summary of responses", "",
         f"Computed by `user_testing/analyze_responses.py` from {n} anonymous responses"
         + (f", {dates[0]:%B %-d} – {dates[-1]:%B %-d, %Y}" if dates else "") + ".",
         "Aggregates only; open-ended answers are kept privately and quoted only after review.", ""]

    L += ["## Who tested", "", "| Question | Answers |", "|---|---|"]
    for name, q in SINGLE.items():
        h = find(q)
        if h:
            c = Counter(en(r[h[0]]) or "(no answer)" for r in rows)
            L.append(f"| {name.capitalize()} | " + "; ".join(f"{k}: {pct(v)}" for k, v in c.most_common()) + " |")

    L += ["", "## Tasks", "", "| Task | " + " | ".join(OUTCOMES) + " | Success rate* |", "|---|" + "---|" * (len(OUTCOMES) + 1)]
    for h in find(TASK_Q):
        c = Counter(en(r[h]) for r in rows if r[h].strip())
        tried = sum(c[o] for o in OUTCOMES[:3])
        ok = c["Easily"] + c["With some difficulty"]
        L.append(f"| {en(bracket(h))} | " + " | ".join(str(c[o]) for o in OUTCOMES) + f" | {(f'{ok / tried:.0%}' if tried else '–')} |")
    L += ["", "*Completed (easily or with some difficulty) among those who tried.", ""]

    L += ["## Ratings (1 = strongly disagree / poor, 5 = strongly agree / excellent)", "", "| Statement | Mean | Median | Answers | Share 4–5 |", "|---|---|---|---|---|"]
    items = [(en(bracket(h)), h) for h in find(RATE_Q)] + [(name, h) for name, q in SCALES.items() for h in find(q)[:1]]
    for name, h in items:
        v = [x for x in (num(r[h]) for r in rows) if x is not None]
        if v:
            L.append(f"| {name} | {statistics.mean(v):.2f} | {statistics.median(v):g} | {len(v)} | {sum(x >= 4 for x in v) / len(v):.0%} |")
        else:
            L.append(f"| {name} | – | – | 0 | – |")

    L += ["", "## Open-ended answers", "", "| Question | Answers received |", "|---|---|"]
    priv = ["# FraudSignal user testing: open-ended answers (PRIVATE: review and anonymise before quoting)", ""]
    for name, q in OPEN.items():
        h = find(q)
        ans = [r[h[0]].strip() for r in rows if h and r[h[0]].strip()]
        L.append(f"| {name} | {len(ans)} |")
        priv += [f"## {name}", ""] + [f"- {a}" for a in ans] + [""]
    L += ["", "Themes from these answers, and the changes made in response, are recorded by hand in",
          "FINAL_PROJECT_SUMMARY.md §10.", ""]

    OUT_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC.write_text("\n".join(L))
    OUT_PRIVATE.parent.mkdir(parents=True, exist_ok=True)
    OUT_PRIVATE.write_text("\n".join(priv))
    print(f"{n} responses → {OUT_PUBLIC.relative_to(ROOT) if OUT_PUBLIC.is_relative_to(ROOT) else OUT_PUBLIC} (aggregates) and {OUT_PRIVATE} (comments, private)")


if __name__ == "__main__":
    main()
