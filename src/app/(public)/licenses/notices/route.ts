import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import lock from "../../../../../package-lock.json";

export const dynamic = "force-static";

async function notices(directory: string) {
  const names = (await readdir(directory)).filter((name) => /^(license|copying|notice)|(?:-license|-ofl)\./i.test(name) || /^OFL-/i.test(name));
  return Promise.all(names.sort().map((name) => readFile(join(directory, name), "utf8")));
}

export async function GET() {
  const root = process.cwd();
  const [vendored, fonts, dependencies] = await Promise.all([
    notices(join(root, "docs", "licenses")),
    notices(join(root, "public", "fonts")),
    Promise.all(Object.entries(lock.packages).filter(([path, pkg]) => path && !("dev" in pkg && pkg.dev)).map(async ([path, pkg]) => {
      const files = await notices(join(root, path)).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT" && "optional" in pkg && pkg.optional) return [];
        throw error;
      });
      return files.length ? [`${path} @ ${"version" in pkg ? pkg.version : ""}`, ...files].join("\n\n") : "";
    })),
  ]);
  const special = "GSAP 3.13.0 uses the GSAP Standard License: https://gsap.com/standard-license/\n" +
    "QR Code Generator 2.0.4 © 2009 Kazuhiko Arase, MIT: https://opensource.org/license/mit\n" +
    "QR Code is a registered trademark of DENSO WAVE INCORPORATED.";
  return new Response(["NetLore third-party distribution notices", special, ...new Set([...vendored, ...fonts, ...dependencies].filter(Boolean))].join("\n\n-----\n\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="netlore-third-party-notices.txt"' },
  });
}
