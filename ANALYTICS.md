# Visitor analytics: Cloudflare Web Analytics (ACTIVE since 14 December 2026)

Cloudflare Web Analytics, free plan. The site `isabelsm20f-create.github.io` was added in the dashboard, and
hosting stays on GitHub Pages. Every page except the fraud-help page loads Cloudflare's beacon.
`tests/test_analytics.mjs` and `tests/browser_check.mjs` check this on every build, including the automatic ones.

## Approach

- **Tool:** Cloudflare Web Analytics, the free JavaScript beacon. It works for sites that are not proxied
  through Cloudflare, so GitHub Pages hosting stays unchanged.
- **Switch:** `site/site.config.json` → `analytics`.

  ```json
  "analytics": { "provider": "cloudflare", "enabled": true, "token": "a0344bca2ee94098bbec8cc12a326987", "exclude": ["help"] }
  ```

  The build (`site/head.mjs` → `analyticsTag`, used by `site/postbuild.mjs` and `site/static.mjs`) adds this
  tag to each page's head:

  ```html
  <!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "…", "spa": false}'></script><!-- End Cloudflare Web Analytics -->
  ```

  It adds the tag only when all of these hold:
  - `enabled` is `true`;
  - the token is a 32-character hexadecimal site token (otherwise the build stops with an error);
  - the page is not excluded;
  - the build is public (`npm run build:private` never includes it).
- **What is not measured:**
  - **The fraud-help page (`help.html`) is excluded entirely.** No beacon loads there, so visits to it and
    clicks to the FTC, FBI or CFPB reporting sites are not recorded.
  - **No click or custom events.** The site sends none. Cloudflare's documentation describes page loads,
    navigation and performance timing only.
  - **`"spa": false`.** Changing a filter, state or company rewrites the page address. With this setting
    those changes are not recorded as extra page views, which Cloudflare's SPA tracking would otherwise do.
  - Nothing typed into the site (for example the warnings search) is sent anywhere. Those features run in the
    browser.
- **What Cloudflare records**, per its documentation (developers.cloudflare.com/web-analytics, read 14 Dec 2026):
  - page loads and performance timing;
  - country;
  - host and path;
  - referring site;
  - device type, browser and operating system.

  Cloudflare states that it "does not collect or use your visitors' personal data" and "does not track
  individual end users across our customers' Internet properties".
- **Not stated in the pages read** (see "Verification after deployment" below for what was observed):
  - whether the beacon uses cookies or local storage;
  - whether the query string of a page address is recorded. The site's addresses can carry filter choices
    such as `?~state=WA`. These are not personal data, but the notice should be accurate;
  - how long the data are kept.

## Privacy notice (bilingual, already on the site)

The Methods page has a **Privacy** section (`#privacy`), in English and Spanish.

- **While analytics is off,** it says that the site uses no cookies and measures no visits.
- **When the build adds the beacon,** it switches to the analytics text below (`window.__FS_ANALYTICS__`).

The notice therefore stays true in both states.

**English (when on):**
> To understand how many people use the site, FraudSignal uses Cloudflare Web Analytics. It counts page views and
> records the page, the referring site, the country, the type of device, browser and operating system, and how
> fast the page loaded. Cloudflare states that it does not collect visitors' personal data and does not track
> individuals across websites. The "Protect yourself and report fraud" page is never measured. Choosing filters,
> states or companies on a page is not recorded as a separate visit, and nothing you type is sent anywhere. The
> figures are used only to improve this student research project. Your language choice is saved only in your own
> browser.

**Español (cuando está activa):**
> Para saber cuántas personas usan el sitio, FraudSignal utiliza Cloudflare Web Analytics. Cuenta las páginas
> vistas y registra la página, el sitio de procedencia, el país, el tipo de dispositivo, el navegador y el sistema
> operativo, y la velocidad de carga. Cloudflare afirma que no recopila datos personales de los visitantes ni sigue
> a las personas entre sitios web. La página «Protéjase y denuncie el fraude» nunca se mide. Elegir filtros,
> estados o empresas en una página no se registra como una visita aparte, y nada de lo que escriba se envía a
> ningún lugar. Las cifras se usan solo para mejorar este proyecto de investigación estudiantil. Su elección de
> idioma se guarda solo en su propio navegador.

If you add the privacy notice link to the footer, it can point to `methods.html#privacy`.

## Activation (done 14 December 2026; kept for reference)

What you do (free; nothing to buy; GitHub Pages stays the host):
1. Create a free Cloudflare account at https://dash.cloudflare.com/sign-up. No domain, nameserver change or
   payment card is needed for Web Analytics on a site hosted elsewhere.
2. In the dashboard: **Analytics & Logs → Web Analytics → Add a site**. Enter `isabelsm20f-create.github.io`, and
   choose the manual JavaScript snippet (not automatic setup, which needs a domain on Cloudflare).
3. Copy the snippet (or just its 32-character `token`) and send it over.

What happens next (in this repository):
1. `npm run analytics -- on <token or the whole snippet>` switches it on in `site/site.config.json`. The token is
   public: it appears in every measured page. It is not a secret.
2. `npm run build`, then `npm test` and `node tests/browser_check.mjs`. With analytics on, these check that every
   page except the help page loads the beacon, that the help page never does, and that no other server is
   contacted.
3. Commit `site/site.config.json` and `docs/`, and push with your approval.
4. To switch it off: `npm run analytics -- off`, rebuild, commit, push.

Why it survives automatic rebuilds: the switch lives in the committed `site/site.config.json`, which every build
reads. That covers the weekly CFPB update, the shared site build and local builds. A rebuild never turns it off,
and a private build never turns it on.

After the first visits, check in the browser's developer tools (Application → Cookies / Local storage) that the
beacon sets nothing, and record the result here. Cloudflare's documentation does not state this, nor how
long data are kept.

## Tests never count as visits

The browser test (`tests/browser_check.mjs`) lets the beacon script load, and checks that it does, but always
blocks its page-view reports (`cloudflareinsights.com/cdn-cgi/rum`). Test runs, locally and on GitHub, therefore
never inflate the visitor figures.

## Verification after deployment

Checked on the live site on 14 December 2026, after deployment c8b45d8. A fresh headless Chrome profile loaded each
page once, with nothing blocked:

| Check | Result |
|---|---|
| Measured pages (home, trends) | Beacon script 200; page-view reports accepted by Cloudflare (`cdn-cgi/rum`, 200/204) |
| Fraud-help page | **No request to Cloudflare at all** |
| Cookies after the visits | **None** |
| localStorage / sessionStorage on the site | **Empty** (the beacon stores nothing) |
| Filter changes on a page (`spa: false`) | Not reported; one report per page load |
| What a report contains | Page address, referrer, load timing, a random id for that single page load |
| Snippet on the live pages | Exactly Cloudflare's `type='module'` snippet with the site token and `"spa": false`, on 10 pages; absent from `help.html` |

**Answers to the earlier open questions:**
- **Cookies:** none are set, and neither form of browser storage is used.
- **Query string:** the report carries the full page address. A visitor who opens a shared link with filter choices
  (for example `?~state=WA`) sends that address once. These are choices about public data, not personal data, and
  later filter changes are not sent.
- **Retention:** still not stated in the pages read. Check Cloudflare's privacy policy if this needs to be cited.

The two verification visits (home and trends) are the only real reports sent by testing. All automated test runs
block the reports.
