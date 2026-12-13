"""Build site/og/og.html: the 1200x630 social preview, drawn from the published tables (genuine data only).

Run: .venv/bin/python site/og/make_og.py && node site/og/render_og.mjs   (or: npm run og)
Figures match the Overview page: complaints alleging fraud, credit bureaus excluded, complete months from 2018.
"""
import math
import os
from pathlib import Path
import duckdb

ROOT = Path(__file__).resolve().parents[2]
D = ROOT / "docs"
con = duckdb.connect()
snap = con.execute(f"SELECT snapshot_date, last_complete_month, total_complaints FROM '{D}/snapshot.parquet'").fetchone()
_, LC, TOTAL = snap
NAT = f"'{D}/cfpb_national_month.parquet'"
rows = con.execute(f"""
    SELECT month, coalesce(sum(complaints) FILTER (WHERE fraud_class = 'direct_fraud'), 0)
    FROM {NAT} WHERE is_complete_month AND month >= DATE '2018-01-01' AND NOT respondent_is_credit_bureau
    GROUP BY 1 ORDER BY 1""").fetchall()
last12 = sum(n for m, n in rows if m > LC.replace(year=LC.year - 1))
prior12 = sum(n for m, n in rows if LC.replace(year=LC.year - 2) < m <= LC.replace(year=LC.year - 1))
n_issuers = con.execute(f"SELECT count(*) FROM '{D}/issuers.parquet'").fetchone()[0]
yoy = last12 / prior12 - 1

# chart geometry
W, H, L, R, T, B = 1080, 210, 46, 10, 10, 26
xs = [i for i in range(len(rows))]
ymax = max(8000, math.ceil(max(n for _, n in rows) / 2000) * 2000)   # grows with the data, gridlines every 2,000
px = lambda i: L + (W - L - R) * i / (len(rows) - 1)
py = lambda v: T + (H - T - B) * (1 - v / ymax)
path = "M" + " L".join(f"{px(i):.1f},{py(n):.1f}" for i, (_, n) in enumerate(rows))
area = path + f" L{px(len(rows) - 1):.1f},{py(0):.1f} L{px(0):.1f},{py(0):.1f} Z"
grid = "".join(f'<line x1="{L}" x2="{W - R}" y1="{py(v):.1f}" y2="{py(v):.1f}" stroke="{"#98A2B3" if v == 0 else "#E9ECEF"}"/>'
               f'<text x="{L - 8}" y="{py(v) + 4:.1f}" text-anchor="end">{v:,}</text>' for v in range(0, ymax + 1, 2000))
years = "".join(f'<text x="{px(i):.1f}" y="{H - 6}" text-anchor="middle">{m.year}</text>'
                for i, (m, _) in enumerate(rows) if m.month == 1)
fmt = lambda n: f"{n:,}"
millions = f"{TOTAL / 1e6:.1f}"
yoy_txt = f"{'+' if yoy >= 0 else '−'}{abs(yoy) * 100:.1f}%"
# Fonts: the Mac fonts when present (unchanged look locally); otherwise the bundled open-licence fonts
# (Gelasio is metric-compatible with Georgia; Inter stands in for the system sans), so the image renders
# the same way on GitHub's Linux runners. OG_FONTS=bundled forces the bundled fonts (used in CI).
bundled = os.environ.get("OG_FONTS") == "bundled"
SERIF = '"OG Serif",serif' if bundled else 'Georgia,"OG Serif",serif'
SANS = ('"OG Sans",sans-serif' if bundled else
        '-apple-system,BlinkMacSystemFont,"OG Sans","Segoe UI","Helvetica Neue",Arial,sans-serif')
FACES = ('@font-face{font-family:"OG Serif";src:url(fonts/Gelasio.ttf)}'
         '@font-face{font-family:"OG Sans";src:url(fonts/Inter.ttf);font-weight:100 900}')
month = LC.strftime("%B %Y")

html = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>
{FACES}
*{{box-sizing:border-box}} html,body{{margin:0;width:1200px;height:630px;background:#fff;color:#263543;
font-family:{SANS};-webkit-font-smoothing:antialiased}}
.page{{position:relative;width:1200px;height:630px;padding:40px 60px 0;border-top:8px solid #263543}}
.top{{display:flex;justify-content:space-between;align-items:baseline}}
.wm{{font-family:{SERIF};font-size:34px;letter-spacing:-.01em}} .wm i{{color:#4F5B6B}}
.kick{{font-size:15px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:#4F5B6B}}
.row{{display:grid;grid-template-columns:1.32fr 1fr;gap:34px;margin-top:22px}}
h1{{font-family:{SERIF};font-weight:400;font-size:41px;line-height:1.12;letter-spacing:-.015em;margin:0}}
.figs{{display:grid;grid-template-columns:1fr 1fr;gap:3px}}
.f{{padding:11px 14px 12px;border-top:3px solid}} .f b{{display:block;font-size:30px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}}
.f span{{font-size:13.5px;color:#4F5B6B;line-height:1.3;display:block;margin-top:2px}}
.chart{{margin-top:20px}} .cap{{font-size:14px;font-weight:600;margin:0 0 4px}}
svg text{{font-size:13px;fill:#5A6577;font-variant-numeric:tabular-nums}}
.foot{{position:absolute;left:60px;right:60px;bottom:18px;display:flex;justify-content:space-between;font-size:13.5px;color:#4F5B6B;white-space:nowrap}}
</style></head><body><div class="page">
<div class="top"><div class="wm">Fraud<i>Signal</i></div><div class="kick">Independent consumer-complaint research</div></div>
<div class="row">
 <h1>What {millions} million consumer complaints show about fraud allegations at U.S. banks and payment companies</h1>
 <div class="figs">
  <div class="f" style="background:#E5ECF2;border-color:#A9BED5"><b>{fmt(TOTAL)}</b><span>CFPB complaint records processed</span></div>
  <div class="f" style="background:#EAEFE9;border-color:#B8C9B5"><b>{n_issuers}</b><span>banks and payment companies monitored monthly</span></div>
  <div class="f" style="background:#F0EDF5;border-color:#CEC4DF"><b>{fmt(last12)}</b><span>complaints alleging fraud, 12 months to {month}</span></div>
  <div class="f" style="background:#F8F3E7;border-color:#E9D6AE"><b>{yoy_txt}</b><span>on the previous 12 months</span></div>
 </div>
</div>
<div class="chart"><p class="cap">Complaints alleging fraud per month, January 2018 to {month}</p>
<svg width="{W}" height="{H}" viewBox="0 0 {W} {H}">{grid}<path d="{area}" fill="#A9BED5" opacity=".35"/><path d="{path}" fill="none" stroke="#4178B0" stroke-width="2.5" stroke-linejoin="round"/>{years}</svg></div>
<div class="foot"><span>Research by Isabel Sanz Möller · MS Business Analytics, Gonzaga University</span><span>Source: CFPB complaint data · allegations, not verified fraud</span></div>
</div></body></html>"""
(ROOT / "site/og/og.html").write_text(html)
print(f"og.html: {len(rows)} months, last12 {last12:,} prior12 {prior12:,} yoy {yoy:+.1%}, total {TOTAL:,}")
