export type Entry = { name: string; dir: boolean; size: number; items: number | null; mtime: number };

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}

export const api = {
  list: (path: string) => call<{ entries: Entry[] }>(`/api/list?path=${encodeURIComponent(path)}`).then((r) => r.entries),
  mkdir: (path: string) => call("/api/mkdir", { path }),
  touch: (path: string) => call("/api/touch", { path }),
  rename: (from: string, to: string) => call("/api/rename", { from, to }),
  remove: (paths: string[]) => call("/api/delete", { paths }),
  copy: (sources: string[], dest: string) => call<{ created: string[] }>("/api/copy", { sources, dest }).then((r) => r.created),
  move: (sources: string[], dest: string) => call<{ created: string[] }>("/api/move", { sources, dest }).then((r) => r.created),
};

export const rawUrl = (path: string) => `/api/raw?path=${encodeURIComponent(path)}`;
export const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
export const parentOf = (path: string) => path.split("/").slice(0, -1).join("/");
export const baseName = (path: string) => path.split("/").pop() ?? "";
export const toUrl = (path: string) => "/" + path.split("/").map(encodeURIComponent).join("/");
