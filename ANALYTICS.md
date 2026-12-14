# Visitor analytics: Cloudflare Web Analytics (prepared, NOT active)

The site currently loads no analytics and sets no cookies. `tests/test_analytics.mjs` fails if a published page
loads a beacon while analytics is off.

## Approach

- **Tool:** Cloudflare Web Analytics, the free JavaScript beacon. It works for sites that are not proxied
  through Cloudflare, so GitHub Pages hosting stays unchanged.
- **Switch:** `site/site.config.json` → `analytics`.

  ```json
  "analytics": { "provider": "cloudflare", "enabled": false, "token": "", "exclude": ["help"] }
  ```

  The build (`site/head.mjs` → `analyticsTag`, used by `site/postbuild.mjs` and `site/static.mjs`) adds this
  tag to each page's head:

  ```html
  <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"…","spa":false}'></script>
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
- **Not stated in the pages read, so check before activating:**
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

## Activation (only after your approval)

1. In the Cloudflare dashboard: Web Analytics → Add a site → enter `isabelsm20f-create.github.io`. Copy the
   token from the snippet.
2. Set `"enabled": true` and `"token": "<token>"` in `site/site.config.json`. The token is public: it appears
   in every page. It is not a secret.
3. Update `tests/test_analytics.mjs`. Its first two checks assert that analytics is off. Change them to assert
   that it is on and that `help.html` still has no beacon.
4. The browser check (`tests/browser_check.mjs`) fails on any external request. Allow
   `static.cloudflareinsights.com` and `cloudflareinsights.com` in that check.
5. `npm run build`, run the tests, review, then commit and push with approval.
6. To switch it off, set `"enabled": false` and rebuild.
