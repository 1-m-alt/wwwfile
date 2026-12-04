import { ChevronLeft, ChevronRight, File, Folder, House } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, baseName, join, parentOf, rawUrl, toUrl, type Entry } from "./api";
import { formatDate, formatSize } from "./format";
import { EntryIcon } from "./icons";
import { Help } from "./Help";
import { MOD } from "./platform";

type Edit = { kind: "file" | "dir" } | { kind: "rename"; original: string };
type Clip = { mode: "copy" | "cut"; dir: string; names: string[] };
type Flash = { text: string; error?: boolean };

const PAGE = 10;

const sortEntries = (a: Entry, b: Entry) =>
  a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

const plural = (n: number, word = "item") => `${n} ${word}${n === 1 ? "" : "s"}`;

export function Browser() {
  const navigate = useNavigate();
  const path = (useParams()["*"] ?? "").replace(/^\/+|\/+$/g, "");

  const [entries, setEntries] = useState<Entry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [places, setPlaces] = useState<string[]>([]);
  const [showHidden, setShowHidden] = useState(false);

  // Cursor, anchor and selection are tracked by name so they survive reloads.
  const [cursor, setCursor] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [edit, setEdit] = useState<Edit | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [help, setHelp] = useState(false);

  const memory = useRef(new Map<string, string>()); // last cursor per folder
  const pendingFocus = useRef<string | null>(null);
  const requestId = useRef(0);
  const rowRefs = useRef(new Map<string, HTMLElement>());

  const list = useMemo(
    () => entries.filter((e) => showHidden || !e.name.startsWith(".")).sort(sortEntries),
    [entries, showHidden],
  );
  const cursorIndex = list.length ? Math.max(0, list.findIndex((e) => e.name === cursor)) : -1;
  const current = list[cursorIndex] as Entry | undefined;
  const targets = selected.size ? list.filter((e) => selected.has(e.name)).map((e) => e.name) : current ? [current.name] : [];

  const say = useCallback((text: string, error = false) => setFlash({ text, error }), []);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), flash.error ? 5000 : 2500);
    return () => clearTimeout(t);
  }, [flash]);

  const loadPlaces = useCallback(() => {
    api.list("").then(
      (es) => setPlaces(es.filter((e) => e.dir && !e.name.startsWith(".")).sort(sortEntries).slice(0, 9).map((e) => e.name)),
      () => setPlaces([]),
    );
  }, []);

  /** Reload the current folder, optionally moving the cursor/selection to given names. */
  const reload = useCallback(
    async (focus?: { cursor?: string | null; select?: string[] }) => {
      const id = ++requestId.current;
      try {
        const es = await api.list(path);
        if (id !== requestId.current) return;
        setEntries(es);
        setLoadError(null);
        if (focus?.cursor !== undefined) setCursor(focus.cursor), setAnchor(focus.cursor);
        if (focus?.select) setSelected(new Set(focus.select));
      } catch (e) {
        if (id !== requestId.current) return;
        setEntries([]);
        setLoadError((e as Error).message);
      }
    },
    [path],
  );

  // Navigating to a folder.
  useEffect(() => {
    const focus = pendingFocus.current ?? memory.current.get(path) ?? null;
    pendingFocus.current = null;
    setSelected(new Set());
    setEdit(null);
    setConfirmDelete(null);
    reload({ cursor: focus });
  }, [path, reload]);

  useEffect(() => {
    if (cursor) memory.current.set(path, cursor);
  }, [cursor, path]);

  useEffect(loadPlaces, [loadPlaces]);

  // Pick up changes made outside the app.
  useEffect(() => {
    const onFocus = () => (reload(), loadPlaces());
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload, loadPlaces]);

  useEffect(() => {
    if (current) rowRefs.current.get(current.name)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const go = (to: string, focus?: string) => {
    if (to === path) return;
    pendingFocus.current = focus ?? null;
    navigate(toUrl(to));
  };

  const open = (e: Entry | undefined) => {
    if (!e) return;
    if (e.dir) go(join(path, e.name));
    else window.open(rawUrl(join(path, e.name)), "_blank", "noopener");
  };

  const up = () => path && go(parentOf(path), baseName(path));

  const moveCursor = (to: number, extend: boolean) => {
    if (!list.length) return;
    const i = Math.min(list.length - 1, Math.max(0, to));
    const name = list[i].name;
    setCursor(name);
    if (extend) {
      const a = Math.max(0, list.findIndex((e) => e.name === (anchor ?? current?.name)));
      const [lo, hi] = a < i ? [a, i] : [i, a];
      setSelected(new Set(list.slice(lo, hi + 1).map((e) => e.name)));
      if (!anchor) setAnchor(current?.name ?? name);
    } else {
      setSelected(new Set());
      setAnchor(name);
    }
  };

  const toggle = (name: string) => {
    setSelected((s) => {
      const n = new Set(s);
      n.has(name) ? n.delete(name) : n.add(name);
      return n;
    });
    setAnchor(name);
  };

  const run = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (e) {
      say((e as Error).message, true);
      reload();
    }
    loadPlaces();
  };

  const commitEdit = (value: string) => {
    const e = edit;
    setEdit(null);
    const name = value.trim();
    if (!e || !name) return;
    if (name === "." || name === ".." || (e.kind === "rename" && name.includes("/"))) return say("Invalid name", true);
    const first = name.split("/")[0];
    if (first.startsWith(".")) setShowHidden(true);
    run(async () => {
      if (e.kind === "rename") {
        if (name === e.original) return;
        await api.rename(join(path, e.original), join(path, name));
        setClip((c) => (c && c.dir === path && c.names.includes(e.original) ? null : c));
      } else {
        await (e.kind === "dir" ? api.mkdir : api.touch)(join(path, name));
      }
      await reload({ cursor: first, select: [] });
    });
  };

  const doDelete = (names: string[]) => {
    setConfirmDelete(null);
    const gone = new Set(names);
    const after = list.slice(cursorIndex).find((e) => !gone.has(e.name)) ?? [...list].reverse().find((e) => !gone.has(e.name));
    run(async () => {
      await api.remove(names.map((n) => join(path, n)));
      setClip((c) => (c && c.dir === path ? { ...c, names: c.names.filter((n) => !gone.has(n)) } : c));
      await reload({ cursor: after?.name ?? null, select: [] });
      say(`Deleted ${plural(names.length)}`);
    });
  };

  const paste = () => {
    if (!clip || !clip.names.length) return;
    const c = clip;
    run(async () => {
      const sources = c.names.map((n) => join(c.dir, n));
      const created = await (c.mode === "cut" ? api.move : api.copy)(sources, path);
      if (c.mode === "cut") setClip(null);
      await reload({ cursor: created[0], select: created.length > 1 ? created : [] });
      say(`${c.mode === "cut" ? "Moved" : "Copied"} ${plural(created.length)}`);
    });
  };

  // ---- Keyboard ---------------------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || edit) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;
      const handled = () => e.preventDefault();

      if (help) return handled(), setHelp(false);

      if (confirmDelete) {
        handled();
        if (key === "Enter" || key === "y") doDelete(confirmDelete);
        else setConfirmDelete(null);
        return;
      }

      if (e.altKey) return; // leave Alt+←/→ to the browser's history

      if (mod) {
        const k = key.toLowerCase();
        if (k === "a") return handled(), setSelected(new Set(list.map((x) => x.name)));
        if (k === "c" || k === "x") {
          if (!targets.length || window.getSelection()?.toString()) return;
          handled();
          setClip({ mode: k === "c" ? "copy" : "cut", dir: path, names: targets });
          return say(`${plural(targets.length)} ${k === "c" ? "copied" : "cut"} · ${MOD}V to paste`);
        }
        if (k === "v") return handled(), paste();
        if (key === "Backspace") return targets.length && (handled(), setConfirmDelete(targets));
        if (key === "ArrowUp") return handled(), up();
        if (key === "ArrowDown") return handled(), open(current);
        return;
      }

      switch (key) {
        case "ArrowDown":
        case "j":
          return handled(), moveCursor(cursorIndex + 1, e.shiftKey);
        case "ArrowUp":
        case "k":
          return handled(), moveCursor(cursorIndex - 1, e.shiftKey);
        case "J":
          return handled(), moveCursor(cursorIndex + 1, true);
        case "K":
          return handled(), moveCursor(cursorIndex - 1, true);
        case "PageDown":
          return handled(), moveCursor(cursorIndex + PAGE, e.shiftKey);
        case "PageUp":
          return handled(), moveCursor(cursorIndex - PAGE, e.shiftKey);
        case "Home":
          return handled(), moveCursor(0, e.shiftKey);
        case "End":
          return handled(), moveCursor(list.length - 1, e.shiftKey);
        case "g":
          return handled(), moveCursor(0, false);
        case "G":
          return handled(), moveCursor(list.length - 1, false);
        case "Enter":
        case "ArrowRight":
        case "l":
          if (key !== "Enter" && !current?.dir) return;
          return handled(), open(current);
        case "Backspace":
        case "ArrowLeft":
        case "h":
          return handled(), up();
        case " ":
          return current && (handled(), toggle(current.name));
        case "Escape":
          handled();
          if (selected.size) return setSelected(new Set());
          if (clip) return setClip(null), say("Clipboard cleared");
          return;
        case "Delete":
          return targets.length && (handled(), setConfirmDelete(targets));
        case "n":
          return handled(), setEdit({ kind: "file" });
        case "N":
          return handled(), setEdit({ kind: "dir" });
        case "r":
        case "F2":
          return current && (handled(), setEdit({ kind: "rename", original: current.name }));
        case ".":
          return handled(), setShowHidden((v) => !v);
        case "?":
          return handled(), setHelp(true);
        case "~":
        case "0":
          return handled(), go("");
      }
      if (/^[1-9]$/.test(key) && places[+key - 1]) return handled(), go(places[+key - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- Mouse (kept minimal) ---------------------------------------------------------------------
  const click = (e: React.MouseEvent, i: number) => {
    const name = list[i].name;
    if (e.shiftKey) return moveCursor(i, true);
    if (e.metaKey || e.ctrlKey) return setCursor(name), toggle(name);
    moveCursor(i, false);
  };

  // ---- Render -----------------------------------------------------------------------------------
  const crumbs = path ? path.split("/") : [];
  const cutHere = clip?.mode === "cut" && clip.dir === path ? new Set(clip.names) : null;
  const newRow = edit && edit.kind !== "rename" && (
    <div className="row editing">
      {edit.kind === "dir" ? <Folder size={16} strokeWidth={1.6} className="icon" /> : <File size={16} strokeWidth={1.6} className="icon" />}
      <NameInput initial="" onCommit={commitEdit} onCancel={() => setEdit(null)} placeholder={edit.kind === "dir" ? "Folder name" : "File name"} />
      <span />
      <span />
    </div>
  );

  let status: React.ReactNode;
  if (confirmDelete) {
    const what = confirmDelete.length === 1 ? `“${confirmDelete[0]}”` : plural(confirmDelete.length);
    status = (
      <span className="danger">
        Delete {what} permanently? <kbd>Enter</kbd> confirm · <kbd>Esc</kbd> cancel
      </span>
    );
  } else if (flash) {
    status = <span className={flash.error ? "danger" : "bright"}>{flash.text}</span>;
  } else {
    const parts: string[] = [];
    if (clip?.names.length) parts.push(`${plural(clip.names.length)} to ${clip.mode === "cut" ? "move" : "copy"} · ${MOD}V`);
    parts.push(selected.size ? `${selected.size} selected` : "Nothing selected");
    status = parts.join("   ·   ");
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <nav>
          <button className={`nav ${path === "" ? "active" : ""}`} onClick={() => go("")} tabIndex={-1}>
            <House size={16} strokeWidth={1.6} /> Home <kbd className="hint">0</kbd>
          </button>
        </nav>
        {places.length > 0 && (
          <>
            <div className="section">Places</div>
            <nav>
              {places.map((p, i) => (
                <button
                  key={p}
                  className={`nav ${path === p || path.startsWith(p + "/") ? "active" : ""}`}
                  onClick={() => go(p)}
                  tabIndex={-1}
                >
                  <Folder size={16} strokeWidth={1.6} /> <span className="ellipsis">{p}</span> <kbd className="hint">{i + 1}</kbd>
                </button>
              ))}
            </nav>
          </>
        )}
      </aside>

      <main className="main">
        <header className="toolbar">
          <button className="arrow" onClick={() => navigate(-1)} tabIndex={-1} title="Back (Alt+←)">
            <ChevronLeft size={18} strokeWidth={1.6} />
          </button>
          <button className="arrow" onClick={() => navigate(1)} tabIndex={-1} title="Forward (Alt+→)">
            <ChevronRight size={18} strokeWidth={1.6} />
          </button>
          <div className="crumbs">
            <button onClick={() => go("")} tabIndex={-1} className={crumbs.length ? "" : "last"}>
              Home
            </button>
            {crumbs.map((c, i) => (
              <Fragment key={i}>
                <ChevronRight size={14} className="sep" />
                <button
                  onClick={() => go(crumbs.slice(0, i + 1).join("/"))}
                  tabIndex={-1}
                  className={i === crumbs.length - 1 ? "last" : ""}
                >
                  {c}
                </button>
              </Fragment>
            ))}
          </div>
        </header>

        <div className="rows">
          <div className="row head">
            <span>Name</span>
            <span className="right">Size</span>
            <span className="right">Modified</span>
          </div>
          {newRow}
          {loadError && <div className="empty danger">{loadError}</div>}
          {!loadError && !list.length && !newRow && <div className="empty">Empty folder · press <kbd>n</kbd> to create a file</div>}
          {list.map((e, i) => {
            const renaming = edit?.kind === "rename" && edit.original === e.name;
            const cls = [
              "row",
              i === cursorIndex && "cursor",
              selected.has(e.name) && "selected",
              cutHere?.has(e.name) && "cut",
              renaming && "editing",
            ];
            return (
              <div
                key={e.name}
                ref={(el) => void (el ? rowRefs.current.set(e.name, el) : rowRefs.current.delete(e.name))}
                className={cls.filter(Boolean).join(" ")}
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={(ev) => click(ev, i)}
                onDoubleClick={() => open(e)}
              >
                <EntryIcon entry={e} />
                {renaming ? (
                  <NameInput initial={e.name} selectBase={!e.dir} onCommit={commitEdit} onCancel={() => setEdit(null)} />
                ) : (
                  <span className="name">{e.name}</span>
                )}
                <span className="right muted">{formatSize(e)}</span>
                <span className="right muted">{formatDate(e.mtime)}</span>
              </div>
            );
          })}
        </div>

        <footer className="footer">
          <span>
            {plural(list.length)}
            {showHidden && " · hidden shown"} <span className="faint">· ? shortcuts</span>
          </span>
          <span className="status">{status}</span>
        </footer>
      </main>

      {help && <Help onClose={() => setHelp(false)} />}
    </div>
  );
}

function NameInput(props: {
  initial: string;
  selectBase?: boolean;
  placeholder?: string;
  onCommit: (v: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current!;
    el.focus();
    const dot = props.selectBase ? props.initial.lastIndexOf(".") : -1;
    el.setSelectionRange(0, dot > 0 ? dot : props.initial.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    commit ? props.onCommit(ref.current!.value) : props.onCancel();
  };
  return (
    <input
      ref={ref}
      className="name-input"
      defaultValue={props.initial}
      placeholder={props.placeholder}
      spellCheck={false}
      autoComplete="off"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") e.preventDefault(), finish(true);
        if (e.key === "Escape") e.preventDefault(), finish(false);
      }}
      onBlur={() => finish(false)}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    />
  );
}
