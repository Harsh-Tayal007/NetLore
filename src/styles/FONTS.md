# Local fonts

The Latin IBM Plex assets are vendored from Fontsource 5.3.0. Keep each SIL Open Font License alongside its file.

| File | Source | Bytes |
| --- | --- | ---: |
| `ibm-plex-sans-latin-wght-normal.woff2` | [IBM Plex Sans Variable](https://www.npmjs.com/package/@fontsource-variable/ibm-plex-sans/v/5.3.0) | 45,712 |
| `ibm-plex-mono-latin-400-normal.woff2` | [IBM Plex Mono](https://www.npmjs.com/package/@fontsource/ibm-plex-mono/v/5.3.0) | 14,708 |

Both files total 60,420 bytes on disk. CSS uses Sans at weights 400–600 and Mono at 400. Browsers request Mono when a page uses it, and system fonts supply glyphs outside these Latin files.
