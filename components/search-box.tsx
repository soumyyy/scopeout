"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useStart } from "./start";

type Ready = { slug: string; name: string };
type Option = { key: string; name: string; note: string; slug?: string };

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function SearchBox({ ready, initial = "", label }: { ready: Ready[]; initial?: string; label: string }) {
  const id = useId();
  const router = useRouter();
  const { start, busy, error, setError } = useStart();
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [names, setNames] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLFormElement>(null);

  // The full app list is only needed once someone starts to type.
  const load = () => {
    if (!names.length) void import("@/content/catalog.json").then((m) => setNames(m.default.apps.map((a) => a.name)));
  };

  const options = useMemo<Option[]>(() => {
    const q = clean(text);
    if (!q) return [];
    const rank = (name: string) => {
      const n = clean(name);
      return n === q ? 0 : n.startsWith(q) ? 1 : name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) ? 2 : n.includes(q) && q.length > 2 ? 3 : 9;
    };
    const have = new Set(ready.flatMap((r) => [clean(r.name), clean(r.slug)]));
    const mine = ready.filter((r) => rank(r.name) < 9).map((r) => ({ key: r.slug, name: r.name, slug: r.slug, note: "Guide ready", order: rank(r.name) }));
    const rest = names
      .filter((n) => !have.has(clean(n)) && rank(n) < 9)
      .map((n) => ({ key: `new-${n}`, name: n, note: "New guide, a few minutes", order: rank(n) + 0.5 }));
    return [...mine, ...rest].sort((a, b) => a.order - b.order || a.name.length - b.name.length).slice(0, 7);
  }, [text, names, ready]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  function go(option?: Option) {
    setOpen(false);
    const name = option?.name ?? text.trim();
    if (!name) {
      setError("Type an app name or its website.");
      input.current?.focus();
      return;
    }
    if (option) setText(option.name);
    const known = option?.slug ?? ready.find((r) => clean(r.name) === clean(name) || clean(r.slug) === clean(name))?.slug;
    if (known) router.push(`/guides/${known}`);
    else void start(name);
  }

  const shown = open && options.length > 0;
  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);
  const list = (
    <ul className="options" id={`${id}-list`} role="listbox" aria-label="Apps" hidden={!shown}>
      {shown && options.map((o, i) => (
        <li
          key={o.key}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          onPointerMove={() => setActive(i)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => go(o)}
        >
          <span>{o.name}</span>
          <span className="muted">{o.note}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <form
      ref={box}
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(shown ? options[active] : undefined);
      }}
    >
      <label className="vh" htmlFor={`${id}-in`}>{label}</label>
      <div className="search-row">
        <div className="field">
        <input
          id={`${id}-in`}
          ref={input}
          type="text"
          role="combobox"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={120}
          placeholder="App name or website"
          aria-expanded={shown}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={shown && active >= 0 ? `${id}-${active}` : undefined}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : `${id}-hint`}
          value={text}
          onFocus={load}
          onChange={(e) => {
            load();
            setText(e.target.value);
            setActive(-1);
            setOpen(true);
            if (error) setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              if (!options.length) return;
              e.preventDefault();
              if (!open) return setOpen(true);
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((a) => (a + step + options.length + 1 + 1) % (options.length + 1) - 1);
            } else if (e.key === "Escape") {
              setOpen(false);
              setActive(-1);
            }
          }}
          onBlur={() => setOpen(false)}
        />
        {list}
        </div>
        <button className="btn main" type="submit" disabled={busy}>{busy ? "Starting" : "Get the guide"}</button>
      </div>
      {error
        ? <p className="error" id={`${id}-err`} role="alert">{error}</p>
        : <p className="hint" id={`${id}-hint`}>If we have no guide yet, agents research the app while you watch. That usually takes three to four minutes.</p>}
    </form>
  );
}
