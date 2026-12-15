# Self-hosted DuckDB extensions

The in-browser database engine (DuckDB-WASM 1.33.1-dev45.0, DuckDB v1.5.1) needs three extensions:

| Extension | Why | Licence of the code inside |
|---|---|---|
| `json` | loaded by Malloy's DuckDB-WASM connection | DuckDB (MIT); yyjson (MIT) |
| `icu` | loaded by Malloy (time zones, dates) | DuckDB (MIT); ICU (Unicode License) |
| `parquet` | reads the site's `.parquet` data files | DuckDB (MIT); Apache Thrift and Apache Parquet format (Apache-2.0); Snappy (BSD-3-Clause); LZ4 (BSD-2-Clause); Brotli (MIT) |

By default DuckDB downloads them from `extensions.duckdb.org`. Some networks block that host, which left
the Corporate Risk Monitor and the Scams state view unable to load (reported by an independent tester,
14 December 2026). These are the official, signed binaries, downloaded unmodified from
`https://extensions.duckdb.org/v1.5.1/wasm_eh/` and served from this site instead. `LICENSES/` holds the
licence texts, taken from the DuckDB source at tag v1.5.1.

`site/postbuild.mjs` copies them to `docs/duckdb/extensions/`, checks each SHA-256 against
`manifest.json`, and makes the engine install extensions from there (`SET custom_extension_repository`).
The build stops if the installed `@duckdb/duckdb-wasm` version differs from the one in `manifest.json`.

**After upgrading `@duckdb/duckdb-wasm`:** open any engine page with DevTools, note the DuckDB version in
the extension URLs (`/<version>/wasm_eh/…`), download the three files for that version from
`https://extensions.duckdb.org/<version>/wasm_eh/<name>.duckdb_extension.wasm`, replace this folder's
contents, update `manifest.json`, and run `npm run build` and `node tests/browser_check.mjs`.
