import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootArg = process.argv.slice(2).find((a) => !a.startsWith("-"));
const ROOT = path.resolve(rootArg ?? process.env.ROOT ?? os.homedir());
const PORT = Number(process.env.PORT ?? 4321);
const PROD = process.env.NODE_ENV === "production";
const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Resolve a root-relative path, refusing anything that escapes the root. */
function abs(p: unknown): string {
  const rel = typeof p === "string" ? p : "";
  const r = path.resolve(ROOT, "./" + rel);
  if (!isInside(r, ROOT)) throw new HttpError(400, "Path is outside the root");
  return r;
}

const isInside = (child: string, parent: string) =>
  child === parent || child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep);

const exists = (p: string) => fs.lstat(p).then(() => true, () => false);

function names(v: unknown): string[] {
  if (!Array.isArray(v) || !v.every((s) => typeof s === "string")) throw new HttpError(400, "Expected a list of paths");
  return v;
}

/** "a.txt" -> "a copy.txt" -> "a copy 2.txt" ... */
async function uniqueTarget(dir: string, name: string, isDir: boolean) {
  let target = path.join(dir, name);
  if (!(await exists(target))) return target;
  const ext = isDir ? "" : path.extname(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  for (let i = 1; ; i++) {
    target = path.join(dir, `${base} copy${i > 1 ? " " + i : ""}${ext}`);
    if (!(await exists(target))) return target;
  }
}

async function transfer(mode: "copy" | "move", sources: string[], dest: unknown) {
  const destAbs = abs(dest);
  if (!(await fs.stat(destAbs)).isDirectory()) throw new HttpError(400, "Destination is not a folder");
  const created: string[] = [];
  for (const s of sources) {
    const src = abs(s);
    const name = path.basename(src);
    if (src === ROOT) throw new HttpError(400, "Cannot " + mode + " the root folder");
    const st = await fs.lstat(src);
    if (st.isDirectory() && isInside(destAbs, src)) throw new HttpError(400, `Cannot ${mode} "${name}" into itself`);
    if (mode === "move" && path.dirname(src) === destAbs) {
      created.push(name);
      continue;
    }
    const target = await uniqueTarget(destAbs, name, st.isDirectory());
    if (mode === "copy") {
      await fs.cp(src, target, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
    } else {
      try {
        await fs.rename(src, target);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
        await fs.cp(src, target, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
        await fs.rm(src, { recursive: true });
      }
    }
    created.push(path.basename(target));
  }
  return created;
}

const app = express();

// Only answer requests addressed to localhost from our own pages (blocks DNS rebinding and cross-site requests).
app.use("/api", (req: Request, _res: Response, next: NextFunction) => {
  const host = req.headers.host ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) throw new HttpError(403, "Forbidden host");
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== host) throw new HttpError(403, "Forbidden origin");
  next();
});
app.use(express.json());

app.get("/api/list", async (req, res) => {
  const dir = abs(req.query.path);
  const dirents = await fs.readdir(dir, { withFileTypes: true });
  const entries = await Promise.all(
    dirents.map(async (d) => {
      const full = path.join(dir, d.name);
      try {
        const st = await fs.stat(full);
        const isDir = st.isDirectory();
        let items: number | null = null;
        if (isDir) items = await fs.readdir(full).then((l) => l.length, () => null);
        return { name: d.name, dir: isDir, size: st.size, items, mtime: st.mtimeMs };
      } catch {
        return { name: d.name, dir: false, size: 0, items: null, mtime: 0 }; // broken link, no access...
      }
    }),
  );
  res.json({ entries });
});

app.get("/api/raw", (req, res, next) => {
  res.sendFile(abs(req.query.path), { dotfiles: "allow" }, (err) => err && next(err));
});

app.post("/api/mkdir", async (req, res) => {
  const p = abs(req.body.path);
  if (await exists(p)) throw new HttpError(409, "Already exists");
  await fs.mkdir(p, { recursive: true });
  res.json({ ok: true });
});

app.post("/api/touch", async (req, res) => {
  const p = abs(req.body.path);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, "", { flag: "wx" });
  res.json({ ok: true });
});

app.post("/api/rename", async (req, res) => {
  const from = abs(req.body.from);
  const to = abs(req.body.to);
  if (from === ROOT) throw new HttpError(400, "Cannot rename the root folder");
  // Allow case-only renames on case-insensitive file systems.
  if (from.toLowerCase() !== to.toLowerCase() && (await exists(to))) throw new HttpError(409, "Already exists");
  await fs.rename(from, to);
  res.json({ ok: true });
});

app.post("/api/delete", async (req, res) => {
  for (const p of names(req.body.paths)) {
    const a = abs(p);
    if (a === ROOT) throw new HttpError(400, "Cannot delete the root folder");
    await fs.rm(a, { recursive: true });
  }
  res.json({ ok: true });
});

app.post("/api/copy", async (req, res) => {
  res.json({ created: await transfer("copy", names(req.body.sources), req.body.dest) });
});

app.post("/api/move", async (req, res) => {
  res.json({ created: await transfer("move", names(req.body.sources), req.body.dest) });
});

app.use("/api", (_req, _res, next) => next(new HttpError(404, "Unknown endpoint")));

const server = http.createServer(app);

if (PROD) {
  app.use(express.static(path.join(APP_DIR, "dist")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: APP_DIR,
    appType: "spa",
    server: { middlewareMode: true, hmr: { server } },
  });
  app.use(vite.middlewares);
}

const ERRNO: Record<string, [number, string]> = {
  ENOENT: [404, "Not found"],
  EEXIST: [409, "Already exists"],
  EACCES: [403, "Permission denied"],
  EPERM: [403, "Operation not permitted"],
  ENOTEMPTY: [409, "Folder is not empty"],
  ENOTDIR: [400, "Not a folder"],
  EISDIR: [400, "Is a folder"],
  EBUSY: [409, "Resource busy"],
  EINVAL: [400, "Invalid name"],
};

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
  const code = (err as NodeJS.ErrnoException)?.code;
  const known = code ? ERRNO[code] : undefined;
  if (!known) console.error(err);
  const [status, message] = known ?? [500, (err as Error)?.message ?? "Unexpected error"];
  res.status(status).json({ error: message });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`wwwfile serving ${ROOT}\n→ http://localhost:${PORT}`);
});
