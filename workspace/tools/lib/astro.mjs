// The Astro integration every front end uses (astro.config.mjs). It makes a
// build fit arweave.net, which serves a manifest through HyperBEAM's
// dev_manifest with no cache headers, no SPA fallback and nested-key paths:
//   - injects __PW__ (node, process, module, build id, share image) from the build target
//   - relative lazy-chunk preload and worker URLs (Vite writes ./_astro/ from inside _astro/)
//   - relative <Image>/<Picture> URLs (Astro ignores assetsPrefix there)
//   - llms.txt, the service worker's precache list, a CSP meta tag hashing every inline script
//   - fails on nested pages and absolute /_astro/ paths
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { llms } from "./llms.mjs";
import { at } from "./paths.mjs";
import { target } from "./target.mjs";

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

export const buildId = () => process.env.PW_BUILD_ID ?? new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");

const csp = (hashes, t) =>
  [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://arweave.net https://*.arweave.net",
    `connect-src 'self' https://arweave.net https://*.arweave.net${t.dev ? ` ${t.node}` : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "font-src 'self'",
    "base-uri 'self'",
    "form-action 'none'",
    "object-src 'none'",
  ].join("; ");

export function permaweb() {
  const t = target();
  const build = buildId();
  return {
    name: "permaweb",
    hooks: {
      "astro:config:setup": ({ updateConfig }) => {
        updateConfig({
          vite: {
            define: {
              __PW__: JSON.stringify({ node: t.node, pid: t.pid, module: t.module, build, dev: t.dev, name: t.app, og: process.env.PW_OG_IMAGE_ID ?? "" }),
            },
          },
        });
      },
      "astro:build:done": ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const files = () => walk(root).map((f) => path.relative(root, f).split(path.sep).join("/"));
        const assets = path.join(root, "_astro");
        if (fs.existsSync(assets)) {
          for (const file of fs.readdirSync(assets).filter((f) => f.endsWith(".js"))) {
            const full = path.join(assets, file);
            const src = fs.readFileSync(full, "utf8");
            const out = src
              .replace(/m\.f=\[([^\]]*)\]/g, (_, list) => `m.f=[${list.replaceAll('"./_astro/', '"./')}]`)
              .replace(/new URL\((["'`])\.\/_astro\//g, "new URL($1./");
            if (out !== src) fs.writeFileSync(full, out);
          }
          // CSS also gets ./_astro/ URLs (fonts and other assets imported
          // from src/), and a stylesheet inside _astro/ that references
          // ./_astro/<file> resolves to _astro/_astro/<file> -> 404. Rewrite
          // those to ./ like the JS chunks above.
          for (const file of fs.readdirSync(assets).filter((f) => f.endsWith(".css"))) {
            const full = path.join(assets, file);
            const src = fs.readFileSync(full, "utf8");
            const out = src.replace(/url\((['"]?)\.\/_astro\//gi, "url($1./");
            if (out !== src) fs.writeFileSync(full, out);
          }
        }
        const html = files().filter((f) => f.endsWith(".html"));
        for (const f of html) {
          const full = path.join(root, f);
          const src = fs.readFileSync(full, "utf8");
          const out = src.replace(/(["'\s,])\/_astro\//g, "$1./_astro/");
          if (out !== src) fs.writeFileSync(full, out);
        }
        for (const f of html.filter((f) => f.includes("/"))) throw new Error(`${f} is a nested page: arweave.net serves /dir as an empty response. Use a flat page (src/pages/name.astro).`);
        for (const f of files().filter((f) => /\.(html|js|css)$/.test(f))) {
          const src = fs.readFileSync(path.join(root, f), "utf8");
          if (/(?:src|href)="\/_astro\//.test(src) || /"\/_astro\//.test(src)) throw new Error(`${f} has an absolute /_astro/ path; asset URLs must be relative`);
        }
        fs.writeFileSync(path.join(root, "llms.txt"), llms(t, { build }));
        const sw = path.join(root, "sw.js");
        if (fs.existsSync(sw)) {
          const list = ["./", ...files().filter((f) => f !== "sw.js").map((f) => `./${f}`)];
          fs.writeFileSync(sw, fs.readFileSync(sw, "utf8").replace("/* PRECACHE */", list.map((p) => JSON.stringify(p)).join(",")));
        }
        for (const f of html) {
          const full = path.join(root, f);
          let page = fs.readFileSync(full, "utf8");
          const hashes = [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
            ([, body]) => `'sha256-${crypto.createHash("sha256").update(body).digest("base64")}'`,
          );
          if (!/<meta charset="utf-8">/i.test(page)) throw new Error(`${f}: no <meta charset="utf-8"> to anchor the CSP`);
          page = page.replace(/<meta charset="utf-8">/i, (m) => `${m}<meta http-equiv="Content-Security-Policy" content="${csp(hashes, t)}">`);
          fs.writeFileSync(full, page);
        }
        fs.writeFileSync(at("dist/.pw-build.json"), JSON.stringify({ target: t.name, build, pid: t.pid, module: t.module }) + "\n");
        logger.info(`permaweb: ${html.length} page(s), target ${t.name}${t.pid ? ` (process ${t.pid.slice(0, 8)}…)` : ""}, build ${build}`);
      },
    },
  };
}
