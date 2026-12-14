# FraudSignal automation: what updates by itself, and what does not

Status on 14 December 2026. "Active" means it runs on GitHub today. "Prepared" means the workflow and its tests
exist but it does nothing until it is merged to `main` and its switch is turned on. Nothing here was activated
in Phase 9.

## 1. Sources and how they update

| Source | Used for | How it updates | Status |
|---|---|---|---|
| CFPB Consumer Complaint Database | Corporate Intelligence, Compare, National trends, CFPB panel of States, Case studies | **Automatic, weekly** (`update-data.yml`, Tuesdays 14:23 UTC): download, 26 validation checks, rebuild, tests, commit, deploy | **Active** on `main` (`FRAUDSIGNAL_AUTOMATION = on`) |
| FBI IC3 annual state reports | Scams, States, Home | Weekly release check plus one year's state-page audit (`radar-update.yml`, Mondays 05:11 UTC). New data are validated, committed and **then rebuilt through `site-build.yml`** | **Active** since 14 Dec 2026 (`FRAUDSIGNAL_RADAR = on`, `FRAUDSIGNAL_RADAR_PUBLISH = on`). Manual fallback: `python pipeline/radar/update_radar.py annual`, then `npm run build` |
| FBI IC3 public service announcements | Latest FBI warnings, Home | Daily (`radar-update.yml`, 06:41 UTC): new announcements are validated and committed. **Redeploy only** (pages read `radar/alerts_latest.json` when opened) | **Active** since 14 Dec 2026. Manual fallback: `python pipeline/radar/update_radar.py alerts` |
| FTC Consumer Sentinel Data Book | Scams, States | **Manual**. ftc.gov refuses scripted requests from the development machine and from GitHub Actions (HTTP 403, probe run 49159667767). Add the new CSV archive to `reference/radar/ftc/` with its SHA-256 in `manifest.csv`, then run the annual update | Manual, once a year (the Data Book appears in February or March) |
| FTC consumer alerts, SEC Investor.gov alerts | (not shown) | Refused with 403 from both places. The daily run records the refusal; the parser is ready if access opens | Not automated |
| U.S. Census population estimates | All per-capita rates | **Manual**: the weekly CFPB update flags a new vintage for review. Update the URLs in `pipeline/30_census.py` | Manual, once a year (December) |
| Company crosswalk, tickers (SEC EDGAR) | Company names, peers | **Manual**, verified by hand (`reference/company_xwalk.csv`). The weekly update flags unmapped CFPB company names | Manual |
| CFPB enforcement actions | Case studies, chart markers | **Manual**, dates checked on each CFPB action page (`reference/regulatory_events.csv`) | Manual |
| FactSet returns, Kenneth French factors | Stock-return test (private) | **Manual, local only**. Never in the repository or the deployment | Private |

## 2. The workflows

| File | Trigger | Does | Status |
|---|---|---|---|
| `update-data.yml` | Tuesdays 14:23 UTC; manual | CFPB update → validation → rebuild → tests → commit `docs/` → deploy → issue on failure | Active |
| `deploy-pages.yml` | push to `docs/**` on main; called | Public-safety check, then uploads `docs/` to GitHub Pages | Active |
| `radar-update.yml` | daily and Mondays; manual | FBI warnings (daily) and annual FBI/FTC check (weekly) → validation → commit `docs/radar/` → **rebuild via `site-build.yml` (annual) or redeploy (warnings)** → issue on failure | Active |
| `site-build.yml` (new) | called by `radar-update.yml`; manual | Checks out the latest main → safety check → build → all test suites + browser test → commit `docs/` → deploy | Active (called by Radar; practice run passed 14 Dec) |
| `radar-access-probe.yml` | manual | Tests whether official FTC/SEC endpoints answer from GitHub | On main, manual only |

### How overlapping runs are handled

- **One rebuild at a time.** The CFPB job and the shared rebuild both use the concurrency group
  `fraudsignal-site`, with `cancel-in-progress: false`. A second rebuild waits; it is never cancelled midway.
- **Every rebuild starts from the latest `main`,** so it includes the newest data of both sources.
- **Different files.**
  - The Radar job may commit only `docs/radar/**` and `reference/radar/http_state.json`.
  - The CFPB job may commit only `docs/**` and `validation/*.md|json`.
  - Each commit step stops if anything else is staged.
- **Push races.** The Radar job waits while a CFPB run is in progress, for up to 90 minutes. Every job then
  rebases on `main` before pushing and retries up to 5 times.
- **Deploys.** These go through `deploy-pages.yml`, whose `pages` group runs one deployment at a time.
- **Queue limit.** GitHub keeps at most one waiting run per concurrency group. If a third rebuild were queued
  while one runs and one waits, the older waiting one would be replaced by the newer one. The newer one
  starts from the latest `main`, so no data are lost.

### When something fails, the previous site stays online

| Failure | What happens |
|---|---|
| CFPB download fails or the file is incomplete | Nothing is published; the failure is recorded in `docs/update_history.json`; an issue is opened (`tests/test_update.py`: network failure, step failure) |
| CFPB validation fails (26 checks, e.g. a drop in total complaints) | Same: previous data and site kept (`test_update.py`, `--inject-failure` practice run) |
| An FBI warning source is unreachable | The archive is kept whole; the error is recorded in `radar_status.json` (`test_workflows.py` C1) |
| A warning fails validation (e.g. not an official https link) | Exit 1, `docs/radar` unchanged byte-for-byte (C2) |
| Annual FBI/FTC validation fails (100+ checks) | Exit 1, `docs/radar` unchanged byte-for-byte (C3) |
| Build or any test fails in `site-build.yml` | No commit, no deploy |
| A file outside the allowed paths is staged | The commit step stops before committing (B5) |
| The deployment fails | GitHub Pages keeps serving the previous deployment; an issue is opened |

### Rollback

To return the site to its previous state:

```bash
git revert <sha-of-the-data-or-rebuild-commit>
git push origin main
```

The push changes `docs/**`, so `deploy-pages.yml` redeploys the previous site. `tests/test_workflows.py` B7
checks that a revert restores the previous files byte-for-byte. An urgent alternative: Actions → "Deploy site"
→ Run workflow, after the revert is on `main`.

## 3. Evidence

| Test | What it covers | Result (14 Dec 2026) |
|---|---|---|
| `tests/test_workflows.py` (new, `npm run test:automation`) | 12 rules read from the workflow files; 9 git scenarios replayed in a throwaway local repository (overlap, rebuild, practice run, unchanged site, stray file, push race, rollback); 4 Radar failure modes on a temporary copy | 25/25 |
| `tests/test_update.py` | CFPB: unchanged file, revisions, total drop, unmapped company, network failure, step failure keeps data, promote/restore | 18/18 |
| `tests/test_radar.py` | FBI/FTC parsing and guard rails | 31/31 |

All replays run in a temporary folder. Every push in them goes to a local bare repository, and the test checks
afterwards that the real repository's HEAD and remotes did not change.

## 4. Activation checklist (only with approval)

1. Merge the Phase 9 branch to `main`. This brings `radar-update.yml` and `site-build.yml`, and the
   `concurrency` change to `update-data.yml`.
2. Practice runs from the Actions tab, with "publish" unticked:
   - "Radar update" with `alerts`;
   - "Radar update" with `annual`;
   - "Site build".
3. Set the repository variable `FRAUDSIGNAL_RADAR = on` (daily and weekly runs commit validated data).
4. Set `FRAUDSIGNAL_RADAR_PUBLISH = on`. Warnings are then redeployed, and annual data are rebuilt and deployed.
5. To pause everything, set the variables to `off`. The site stays as it is.
