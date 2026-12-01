import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const port = Number(process.env.PORT || 3847);
const base = "/us-themes-scanner-site";
const root = path.join(process.cwd(), "out");

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".map": "application/json",
  ".webp": "image/webp",
};

function resolveFile(urlPath) {
  const pathname = decodeURIComponent(urlPath.split("?")[0]);
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return { missingBase: true };
  let rel = pathname.slice(base.length);
  if (rel === "") rel = "/";
  const candidates = [];
  if (rel.endsWith("/")) candidates.push(`${rel}index.html`);
  else {
    candidates.push(rel);
    candidates.push(`${rel}.html`);
    candidates.push(`${rel}/index.html`);
  }
  for (const candidate of candidates) {
    const full = path.normalize(path.join(root, candidate));
    if (!full.startsWith(root)) continue;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return { file: full, redirect: null };
  }
  if (!rel.endsWith("/")) {
    const asDir = path.normalize(path.join(root, rel, "index.html"));
    if (asDir.startsWith(root) && fs.existsSync(asDir)) return { file: null, redirect: `${pathname}/` };
  }
  return { file: null, redirect: null };
}

const server = http.createServer((req, res) => {
  if (!req.url) {
    res.writeHead(400);
    res.end();
    return;
  }
  const found = resolveFile(req.url);
  if (found.missingBase) {
    res.writeHead(302, { Location: `${base}/` });
    res.end();
    return;
  }
  if (found.redirect) {
    res.writeHead(302, { Location: found.redirect });
    res.end();
    return;
  }
  if (!found.file) {
    const fallback = path.join(root, "404.html");
    if (fs.existsSync(fallback)) {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      fs.createReadStream(fallback).pipe(res);
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const type = types[path.extname(found.file)] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": type });
  fs.createReadStream(found.file).pipe(res);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Themes Scanner: http://127.0.0.1:${port}${base}/`);
});
