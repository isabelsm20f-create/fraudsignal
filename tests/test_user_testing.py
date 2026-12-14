"""Checks user_testing/analyze_responses.py on a SYNTHETIC fixture written to a temporary folder (format test
only: these are not user-testing results and are never saved in the repository)."""
import csv, subprocess, sys, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
T = "How did each task go? · ¿Cómo le fue con cada tarea?"
R = "How much do you agree? · ¿Qué tan de acuerdo está?"
H = ["Timestamp", "Which language did you mainly use? · ¿Qué idioma usó principalmente?", "Which device did you use? · ¿Qué dispositivo usó?",
     f"{T} [A. Find the FBI count · Encuentre]", f"{T} [B. Find help · Encuentre]",
     f"{R} [It was easy to find my way around · Fue fácil orientarme]",
     "Overall, how would you rate FraudSignal? · En general, ¿cómo calificaría FraudSignal?",
     "What was most useful? · ¿Qué fue lo más útil?"]
rows = [["12/15/2026 10:00:00", "English", "Phone · Teléfono", "Easily · Fácilmente", "Could not do it · No pude", "5 Strongly agree · Muy de acuerdo", "4", "the map"],
        ["12/16/2026 11:00:00", "Español", "Laptop or desktop · Computadora", "With some difficulty · Con alguna dificultad", "Did not try · No lo intenté", "3", "5", ""]]
with tempfile.TemporaryDirectory() as d:
    d = Path(d); src, pub, priv = d / "r.csv", d / "s.md", d / "c.md"
    with src.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(H); w.writerows(rows)
    out = subprocess.run([sys.executable, str(ROOT / "user_testing/analyze_responses.py"), str(src), str(pub), str(priv)], capture_output=True, text=True)
    s = pub.read_text() if pub.exists() else ""
    checks = [
        ("runs", out.returncode == 0),
        ("counts responses and dates", "from 2 anonymous responses, December 15 – December 16, 2026" in s),
        ("task A: 1 easily, 1 with difficulty, success 100%", "| A. Find the FBI count | 1 | 1 | 0 | 0 | 100% |" in s),
        ("task B: tried once, failed: success 0%", "| B. Find help | 0 | 0 | 1 | 1 | 0% |" in s),
        ("rating mean 4.00 from '5 Strongly agree' and '3'", "| It was easy to find my way around | 4.00 | 4 | 2 | 50% |" in s),
        ("overall mean 4.50", "| Overall rating (1-5) | 4.50 |" in s),
        ("open answers only counted in the public file", "| Most useful | 1 |" in s and "the map" not in s and "the map" in priv.read_text()),
    ]
fail = 0
for name, ok in checks:
    print(("PASS " if ok else "FAIL ") + name); fail += not ok
if fail: print(out.stdout, out.stderr, s[:1500])
print(f"\n{len(checks)} tests, {fail} failed"); sys.exit(1 if fail else 0)
