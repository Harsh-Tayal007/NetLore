# NetLore branding assets

- originals/wordmark-light.svg, wordmark-dark.svg, wordmark-adaptive.svg: byte-for-byte copies of the three uploaded SVG text files, including their original C2PA metadata. No signature verification has been performed.
- reconstructed/mark-light.svg, mark-dark.svg, mark-monochrome.svg, favicon.svg: standalone SVGs reconstructed from the exact visible geometry and colors of the four icon snippets pasted in chat. These are not the original signed files and do not include their C2PA manifests.

Use the supplied outlined wordmark paths, not substitute fonts. Use the small-size favicon variant for app/icon.svg (or the actual App Router directory). Use mark variants for compact header, PWA and extension; generate raster sizes as needed. Adaptive SVG currentColor / CSS variables require an inline or otherwise correctly themed rendering context; prefer fixed variants for external image tags. Use unique mask IDs when inlining multiple monochrome marks. Preserve originals unchanged; any optimized derivatives are separate files and must not claim to carry original valid signatures.
