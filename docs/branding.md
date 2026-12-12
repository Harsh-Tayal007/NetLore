# NetLore branding

The owner supplied the outlined wordmarks and reconstructed standalone marks in [NetLore_Branding_Assets](../branding/NetLore_Branding_Assets/README.md). The original wordmarks retain their original C2PA metadata. The standalone icons were reconstructed from the supplied geometry and carry no C2PA manifest.

| Original | SHA-256 |
| --- | --- |
| `wordmark-light.svg` | `96AB9D6514ADFA19B09F4E8BE36AC0A9783445664ACD47EFDA50056EB3355CE8` |
| `wordmark-dark.svg` | `B547F19529E2DF917B5414145E6DDEC69CED2DC1840DFA1F53D1980502F91C12` |
| `wordmark-adaptive.svg` | `7EE2E75508FE5889EE45D8E402CFAF67318A55B2FE0ABB4438A2AC387E451124` |

`node scripts/prepare-branding.mjs` creates the production files under `public/branding`. It strips provenance metadata from derivatives and checks the recognized SVG elements and attributes. The outlined paths, tile, nodes and gold endpoint retain the supplied geometry and colors. It also generates the App Router favicon and the PWA and extension raster sources, including a maskable icon with padding around the mark.

The site shell, staff console and auth surfaces select external light and dark wordmarks from the server-rendered theme and CSS. Compact staff chrome and full-page messages use the supplied marks. Share cards embed the matching local outlines in server-rendered SVG before rasterization. The popup uses both fixed wordmarks through its system theme media query. The install manifest versions its icon URLs and service worker v3 retires its prior static caches after activation. Reload an existing unpacked extension to see the updated artwork.
