import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useParams,
  useNavigate,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { createClient } from "@supabase/supabase-js";
import {
  categories,
  colors,
  defaultSeverity,
  languages,
  validateAnnotation,
} from "./domain.js";
import "./style.css";
const config = await fetch("/api/auth-config").then((r) => r.json());
const auth = createClient(config.url, config.key);
const qc = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: true } },
});
async function api(path, body) {
  const { data } = await auth.auth.getSession();
  const r = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + (data.session?.access_token || ""),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await r.text();
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    throw Error("API " + r.status + " at " + path + ": " + raw.slice(0, 160));
  }
  if (!r.ok) throw Error(d.error || d.message || "Request failed");
  return d;
}
function App() {
  const [role, R] = useState(null),
    [ready, S] = useState(false),
    [err, E] = useState(""),
    [email, M] = useState(""),
    [password, P] = useState("");
  useEffect(() => {
    let live = true;
    const update = () =>
      api("session")
        .then((x) => {
          if (live) R(x.role);
        })
        .catch(() => {
          if (live) R(null);
        })
        .finally(() => {
          if (live) S(true);
        });
    update();
    const { data } = auth.auth.onAuthStateChange(() => {
      setTimeout(update, 0);
    });
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, []);
  if (!ready) return <main>Loading…</main>;
  if (!role)
    return (
      <div className="login">
        <div className="brand">
          ◈ Parallel Studio <small>RESEARCH WORKSPACE</small>
        </div>
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            E("");
            const { error } = await auth.auth.signInWithPassword({
              email,
              password,
            });
            if (error) E(error.message);
            else
              try {
                R((await api("session")).role);
              } catch (e) {
                E(e.message);
              }
          }}
        >
          <h1>Welcome back</h1>
          <p>Sign in to your research account.</p>
          <label>
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => M(e.target.value)}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              value={password}
              onChange={(e) => P(e.target.value)}
            />
          </label>
          {err && <p className="error">{err}</p>}
          <button className="primary">Sign in</button>
        </form>
      </div>
    );
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/:lang/:page"
          element={
            <Shell
              role={role}
              logout={async () => {
                await auth.auth.signOut();
                qc.clear();
                R(null);
              }}
            />
          }
        />
        <Route
          path="*"
          element={
            <Shell
              role={role}
              logout={async () => {
                await auth.auth.signOut();
                qc.clear();
                R(null);
              }}
            />
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
const pageLabels = {
  overview: "Overview",
  admin: "Dataset management",
  review: "Adjudication",
  trial: "Trial",
  agreement: "IRA TASK",
  evaluation: "Evaluation",
};
const annotatorLabels = { one: "ANNOTATOR 01", two: "ANNOTATOR 02" };

function Shell({ role, logout }) {
  const p = useParams();
  const lang = languages[p.lang] ? p.lang : "en-si";
  const page = p.page || "overview";
  const nav = useNavigate();
  const [resetVersion, setResetVersion] = useState(0);
  function refreshAfterClear() {
    // Reset cached results for every language and discard previous upload form state.
    qc.resetQueries();
    setResetVersion((v) => v + 1);
  }
  const links =
    role === "admin"
      ? ["overview", "admin"]
      : role === "adjudicator"
        ? ["overview", "review"]
        : role === "team"
          ? ["overview", "evaluation"]
          : ["overview", "trial", "agreement"];

  return (
    <div className="shell">
      <aside>
        <div className="brand">
          ◈ Parallel Studio<small>ANNOTATION LAB</small>
        </div>
        <label>
          Language pair
          <select
            value={lang}
            onChange={(e) => nav("/" + e.target.value + "/" + page)}
          >
            {Object.entries(languages).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <nav>
          {links.map((x) => (
            <Link
              key={x}
              className={page === x ? "active" : ""}
              aria-current={page === x ? "page" : undefined}
              to={"/" + lang + "/" + x}
            >
              {pageLabels[x]}
            </Link>
          ))}
        </nav>
        <div className="account">
          <span>{annotatorLabels[role] ?? role}</span>
          <button onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main>
        <header>
          <Link to={"/" + lang + "/overview"}>← Back</Link>
          <span>{languages[lang]}</span>
        </header>
        {!links.includes(page) ? (
          <h2>Access denied</h2>
        ) : page === "overview" ? (
          <Overview lang={lang} links={links} />
        ) : page === "admin" ? (
          <Admin key={resetVersion} lang={lang} />
        ) : page === "review" ? (
          <Review key={lang} lang={lang} />
        ) : (
          <Work key={lang + page + role} lang={lang} stage={page} role={role} />
        )}
        {role === "admin" && links.includes(page) && (
          <ClearAllData key={page + lang} onCleared={refreshAfterClear} />
        )}
      </main>
    </div>
  );
}

function Overview({ lang, links }) {
  const q = useQuery({
    queryKey: [lang, "overview"],
    queryFn: () => api(lang + "/overview"),
  });
  return (
    <>
      <div className="eyebrow">WORKSPACE</div>
      <h1>Research overview</h1>
      {links.includes("trial") ? (
        <p>
          First complete the{" "}
          <Link to={"/" + lang + "/trial"}>{pageLabels.trial}</Link>, then move
          to the{" "}
          <Link to={"/" + lang + "/agreement"}>{pageLabels.agreement}</Link>.
        </p>
      ) : (
        <div className="grid">
          {links
            .filter((x) => x !== "overview")
            .map((x) => (
              <Link className="panel tile" key={x} to={"/" + lang + "/" + x}>
                <h2>{x}</h2>
                <p>Open workspace →</p>
              </Link>
            ))}
        </div>
      )}
      {q.error && <p className="error">{q.error.message}</p>}
      <Progress data={q.data?.progress} />
    </>
  );
}

function Progress({ data = [] }) {
  return (
    <section className="panel">
      <h2>Evaluation progress</h2>
      {data.length === 0 && <p>No evaluation dataset yet.</p>}
      {data.map((x) => (
        <div key={x.batch} className="progressrow">
          <strong>Dataset {x.batch}</strong>
          <span>
            {x.finished} finished · {x.flagged} flagged ·{" "}
            {x.total - x.finished - x.flagged} remaining
          </span>
          <div className="track">
            <i style={{ width: (100 * x.finished) / x.total + "%" }} />
            <b style={{ width: (100 * x.flagged) / x.total + "%" }} />
          </div>
        </div>
      ))}
    </section>
  );
}
function ClearAllData({ onCleared }) {
  const dialog = useRef(null);
  const pending = useRef(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const phrase = "CLEAR ALL";
  const danger = {
    background: "#ad2135",
    color: "white",
    borderColor: "#ad2135",
    fontWeight: 600,
  };

  function open() {
    setConfirmation("");
    setDone(false);
    setError("");
    dialog.current.showModal();
    dialog.current.querySelector("input").focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current || confirmation !== phrase) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api("admin/clear-all", { confirmation });
      if (!result?.ok || result.cleared !== "all-languages")
        throw new Error("Unexpected response");
      dialog.current?.close();
      setDone(true);
      onCleared();
    } catch {
      setError(
        "Could not confirm the reset. Refresh the dashboard to check the data before trying again.",
      );
    } finally {
      setConfirmation("");
      setBusy(false);
      pending.current = false;
    }
  }

  return (
    <section
      className="panel"
      aria-labelledby="reset-title"
      style={{ borderColor: "#efc8cc", marginTop: 32 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h2 id="reset-title" style={{ margin: 0, textTransform: "none" }}>
            Reset all language pairs
          </h2>
          <p style={{ margin: 0 }}>
            Permanently delete all uploaded datasets and annotation work across
            every language pair.
          </p>
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={open}
          style={{ color: "#a51d32", borderColor: "#e4aab2", fontWeight: 600 }}
        >
          Clear all data
        </button>
      </div>
      {done && (
        <p role="status" style={{ color: "#08685f", marginBottom: 0 }}>
          All research data cleared. You can upload new datasets for any
          language pair.
        </p>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="confirm-title"
        aria-describedby="reset-scope"
        onCancel={(e) => {
          if (pending.current) e.preventDefault();
        }}
        style={{
          width: "min(500px, 92vw)",
          border: 0,
          borderRadius: 16,
          padding: 26,
          color: "#172334",
          boxShadow: "0 16px 80px #14233345",
          maxHeight: "90vh",
          overflow: "auto",
        }}
      >
        <form onSubmit={submit}>
          <h2
            id="confirm-title"
            style={{ textTransform: "none", fontSize: 22 }}
          >
            Clear all research data?
          </h2>
          <p id="reset-scope">
            This permanently deletes datasets, uploads, annotations, scores,
            attempts, approvals, flags and history for{" "}
            <strong>all three language pairs</strong> across Trial, IRA TASK and
            Evaluation.
          </p>
          <p>
            Database tables, language options and user accounts will remain.
          </p>
          <p className="danger">
            <strong>This cannot be undone.</strong> Back up any data you need
            first.
          </p>
          <label style={{ fontSize: 15 }}>
            <span>
              Type <strong>CLEAR ALL</strong> to confirm
            </span>
            <input
              value={confirmation}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="off"
              required
              disabled={busy}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              flexWrap: "wrap",
              gap: 10,
              marginTop: 22,
            }}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => dialog.current.close()}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={danger}
              disabled={busy || confirmation !== phrase}
            >
              {busy ? "Clearing…" : "Clear all data"}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

function Admin({ lang }) {
  const q = useQuery({
    queryKey: [lang, "overview"],
    queryFn: () => api(lang + "/overview"),
  });
  return (
    <>
      <h1>Dataset management</h1>
      <p>Import data and configure assessment sizes.</p>
      <div className="grid">
        {["trial", "agreement", "evaluation"].map((s) => (
          <Import
            key={lang + s}
            lang={lang}
            stage={s}
            d={q.data?.datasets.find((x) => x.stage === s)}
            refresh={q.refetch}
          />
        ))}
      </div>
      <Progress data={q.data?.progress} />
      <button
        onClick={async () => {
          try {
            const d = { version: 8, language: lang, pairs: [], history: [] };
            for (const kind of ["pairs", "history"]) {
              let after = "0";
              do {
                const page = await api(
                  lang + "/export?kind=" + kind + "&after=" + after,
                );
                d[kind].push(...page.rows);
                after = page.next;
              } while (after !== null);
            }
            d.pairs.sort((a, b) => a.seq - b.seq);
            d.finalized =
              d.pairs.length > 0 &&
              d.pairs.every((p) => p.status && p.status !== "flagged");
            const u = URL.createObjectURL(
              new Blob([JSON.stringify(d, null, 2)], {
                type: "application/json",
              }),
            );
            const a = document.createElement("a");
            a.href = u;
            a.download = lang + "-evaluation.json";
            a.click();
            URL.revokeObjectURL(u);
          } catch (e) {
            alert(e.message);
          }
        }}
      >
        Export evaluation JSON
      </button>
    </>
  );
}
function Import({ lang, stage, d, refresh }) {
  const [file, F] = useState(null),
    [count, C] = useState(""),
    [busy, B] = useState(false),
    [msg, M] = useState("");
  useEffect(() => C(String(d?.sample_count ?? "")), [d?.sample_count]);
  async function run(fn) {
    B(true);
    M("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      M(e.message);
    } finally {
      B(false);
    }
  }
  async function upload() {
    if (!file) return;
    const content = await new Promise((ok, no) => {
      const f = new FileReader();
      f.onload = () => ok(f.result.split(",")[1]);
      f.onerror = no;
      f.readAsDataURL(file);
    });
    let x;
    if (content.length <= 1000000) {
      x = await api(lang + "/upload", { stage, content });
    } else {
      const uploadId = crypto.randomUUID(),
        chunkCount = Math.ceil(content.length / 1000000);
      if (chunkCount > 40) throw Error("File exceeds 30 MB limit");
      for (let index = 0; index < chunkCount; index++) {
        M(`Uploading part ${index + 1} of ${chunkCount}…`);
        await api(lang + "/upload-chunk", {
          uploadId,
          index,
          content: content.slice(index * 1000000, (index + 1) * 1000000),
        });
      }
      M("Importing dataset…");
      x = await api(lang + "/upload", { stage, uploadId, chunkCount });
    }
    M(
      `Imported ${x.count} pairs. ${x.warnings.length ? "Skipped: " + x.warnings.join(", ") : ""}`,
    );
  }
  return (
    <section className="panel">
      <h2>{pageLabels[stage]}</h2>
      <p>{d ? `${d.total} pairs imported` : "Not imported"}</p>
      {!d ? (
        <>
          <input
            type="file"
            accept={stage === "evaluation" ? ".zip" : ".csv"}
            onChange={(e) => F(e.target.files[0])}
          />
          <button
            className="primary"
            disabled={!file || busy}
            onClick={() => run(upload)}
          >
            Upload dataset
          </button>
        </>
      ) : stage !== "evaluation" ? (
        <>
          <label>
            Assessment size
            <input
              type="number"
              min="1"
              max={d.total}
              value={count}
              onChange={(e) => C(e.target.value)}
            />
          </label>
          <button
            disabled={busy}
            onClick={() =>
              confirm("Reset this assessment and change count?") &&
              run(() =>
                api(lang + "/configure", { stage, count: Number(count) }),
              )
            }
          >
            Save count
          </button>
          <button
            disabled={busy}
            onClick={() =>
              confirm("Reset this assessment?") &&
              run(() => api(lang + "/configure", { stage }))
            }
          >
            Reset {pageLabels[stage]}
          </button>
          {stage === "agreement" && (
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                confirm(
                  "Permanently clear all " +
                    pageLabels.agreement +
                    " attempts?",
                ) && run(() => api(lang + "/configure", { stage, clear: true }))
              }
            >
              Clear all attempts
            </button>
          )}
        </>
      ) : null}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
function Work({ lang, stage, role }) {
  const key = [lang, stage, "work", role];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api(lang + "/" + stage + "/work"),
    refetchInterval: (q) =>
      q.state.data?.locked || q.state.data?.pairs?.length === 0 ? 3000 : false,
  });
  const [ack, A] = useState(false);
  const d = q.data;
  useEffect(() => A(false), [d?.attempt, d?.locked]);
  if (q.error)
    return (
      <p className="error">
        {q.error.message} <button onClick={() => q.refetch()}>Retry</button>
      </p>
    );
  if (!d) return <p>Loading workspace…</p>;
  if (d.locked)
    return (
      <div className="empty panel">
        <h2>{d.locked}</h2>
      </div>
    );
  if (!d.pairs.length)
    return (
      <div className="empty panel">
        {ack ? (
          <h2>You have completed.</h2>
        ) : (
          <button className="primary" onClick={() => A(true)}>
            Complete
          </button>
        )}
      </div>
    );
  const pair = d.pairs[0];
  return (
    <>
      <div className="eyebrow">{pageLabels[stage]}</div>
      <h1>Annotation workspace</h1>
      <p>
        {d.done} / {d.total} submitted{" "}
        {pair.batch && ` · Dataset ${pair.batch} · ${pair.category}`}
      </p>
      <div className="track">
        <i style={{ width: (100 * d.done) / d.total + "%" }} />
      </div>
      <Editor
        key={String(d.attempt) + ":" + pair.id}
        pair={pair}
        draftKey={[role, lang, stage, d.attempt, pair.id].join(":")}
        flag={stage === "evaluation"}
        save={async (record) => {
          await api(lang + "/" + stage + "/save", {
            id: pair.id,
            attempt: d.attempt,
            record,
          });
          qc.setQueryData(key, (old) => ({
            ...old,
            done: old.done + 1,
            pairs: old.pairs.slice(1),
          }));
          q.refetch();
        }}
      />
    </>
  );
}
const sentenceLabels = { source: "Source Sentence", target: "Target Sentence" };

function TranslationScore({ score, onChange, disabled }) {
  const id = React.useId();
  return (
    <section className="panel" aria-labelledby={id + "-title"}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <h2 id={id + "-title"} style={{ margin: 0 }}>
          Translation Score
        </h2>
        <output
          htmlFor={id}
          style={{
            color: "#08685f",
            background: "#e4f6f2",
            borderRadius: 8,
            padding: "3px 12px",
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {score} / 100
        </output>
      </div>
      <p id={id + "-hint"} style={{ margin: "4px 0 6px", fontSize: 14 }}>
        Rate the overall translation quality of this sentence pair.
      </p>
      <input
        id={id}
        type="range"
        min="1"
        max="100"
        step="1"
        value={score}
        aria-labelledby={id + "-title"}
        aria-describedby={id + "-hint"}
        aria-valuetext={score + " out of 100"}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          display: "block",
          margin: 0,
          height: 32,
          cursor: disabled ? "wait" : "pointer",
        }}
      />
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          color: "#53667a",
          fontSize: 13,
        }}
      >
        <span>1 · Poor</span>
        <span>100 · Excellent</span>
      </div>
    </section>
  );
}

function Editor({ pair, draftKey, flag, save, initial }) {
  const key = "studio-draft:" + draftKey;
  const read = () => {
    try {
      return (
        JSON.parse(localStorage.getItem(key)) ||
        initial || { errors: [], confidence: 100 }
      );
    } catch {
      return initial || { errors: [], confidence: 100 };
    }
  };
  const [draft, D] = useState(read),
    [cat, C] = useState(categories[0]),
    [spans, S] = useState([]),
    [busy, B] = useState(false),
    [err, E] = useState("");
  const refs = { source: useRef(null), target: useRef(null) };
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(draft));
  }, [draft]);
  function select(side) {
    const sel = window.getSelection();
    if (
      !sel ||
      sel.isCollapsed ||
      !refs[side].current.contains(sel.anchorNode) ||
      !refs[side].current.contains(sel.focusNode)
    )
      return;
    const range = sel.getRangeAt(0),
      before = range.cloneRange();
    before.selectNodeContents(refs[side].current);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length,
      text = range.toString();
    S((old) => [
      ...old.filter((x) => x.side !== side),
      { side, start, end: start + text.length, text },
    ]);
  }
  function clearSelection() {
    window.getSelection()?.removeAllRanges();
    S([]);
    E("");
  }

  function add() {
    const errors = [
      ...draft.errors,
      { category: cat, severity: defaultSeverity(cat), spans },
    ];
    try {
      validateAnnotation(pair, { status: "annotated", errors });
      D({ ...draft, errors });
      clearSelection();
    } catch (e) {
      E(e.message);
    }
  }

  async function submit(status) {
    B(true);
    E("");
    try {
      const record = {
        ...draft,
        status,
        errors: status === "pass" ? [] : draft.errors,
      };
      validateAnnotation(pair, record, flag);
      await save(record);
      localStorage.removeItem(key);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  function marked(side) {
    const text = pair[side];
    const marks = draft.errors
      .flatMap((e) =>
        e.spans
          .filter((s) => s.side === side)
          .map((s) => ({
            ...s,
            color: colors[categories.indexOf(e.category)],
          })),
      )
      .sort((a, b) => a.start - b.start);
    let pos = 0;
    const out = [];
    for (const m of marks) {
      out.push(
        text.slice(pos, m.start),
        <mark key={m.start} style={{ background: m.color }}>
          {text.slice(m.start, m.end)}
        </mark>,
      );
      pos = m.end;
    }
    out.push(text.slice(pos));
    return out;
  }
  // The existing API and saved drafts use "confidence" for the single pair-level score.
  return (
    <div className="editor">
      <div>
        {["source", "target"].map((side) => (
          <section className="panel sentence" key={side}>
            <div className="eyebrow">{sentenceLabels[side]}</div>
            <div
              ref={refs[side]}
              onMouseUp={() => select(side)}
              onKeyUp={() => select(side)}
              tabIndex={0}
            >
              {marked(side)}
            </div>
          </section>
        ))}
        <TranslationScore
          score={draft.confidence}
          disabled={busy}
          onChange={(score) => D((prev) => ({ ...prev, confidence: score }))}
        />
        <section className="panel">
          <h2 style={{ marginBottom: 0 }}>
            Recorded Errors <small>({draft.errors.length})</small>
          </h2>
          {draft.errors.map((e, i) => (
            <div className="errorrow" key={i}>
              <span
                style={{ background: colors[categories.indexOf(e.category)] }}
                className="dot"
              />
              <strong>{e.category}</strong>
              <span>{e.severity}</span>
              <button
                disabled={busy}
                onClick={() =>
                  D({
                    ...draft,
                    errors: draft.errors.filter((_, j) => i !== j),
                  })
                }
              >
                Remove
              </button>
            </div>
          ))}
        </section>
      </div>
      <div className="controls">
        <section className="panel">
          <h2 id="error-category-title">Select Error Category</h2>
          <select
            aria-labelledby="error-category-title"
            value={cat}
            disabled={busy}
            onChange={(e) => C(e.target.value)}
          >
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <p>
            Severity{" "}
            <strong className={"severity " + defaultSeverity(cat)}>
              {defaultSeverity(cat)}
            </strong>
          </p>
          {spans.map((s) => (
            <p key={s.side} style={{ overflowWrap: "anywhere" }}>
              <strong>{sentenceLabels[s.side]}</strong>
              <br />
              {s.text}
            </p>
          ))}
          <div
            role="group"
            aria-label="Selection actions"
            style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
          >
            <button
              type="button"
              onClick={add}
              disabled={!spans.length || busy}
              style={{
                flex: "1 0 auto",
                width: "auto",
                margin: 0,
                paddingInline: 10,
              }}
            >
              + Add error
            </button>
            <button
              type="button"
              onClick={clearSelection}
              disabled={!spans.length || busy}
              style={{
                flex: "1 0 auto",
                width: "auto",
                margin: 0,
                paddingInline: 10,
              }}
              title="Clear pending highlights from both sentences"
            >
              Clear selection
            </button>
          </div>
        </section>
        {err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
        <div role="group" aria-label="Sentence pair actions">
          <button
            className="primary"
            disabled={busy || !draft.errors.length}
            onClick={() => submit("annotated")}
          >
            {busy ? "Saving…" : "Submit & next →"}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              confirm("Discard this pair without errors?") && submit("pass")
            }
          >
            Discard
          </button>
          {flag && (
            <button disabled={busy} onClick={() => submit("flagged")}>
              ⚑ Flag for adjudication
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Review({ lang }) {
  const q = useQuery({
    queryKey: [lang, "review"],
    queryFn: () => api(lang + "/review"),
    refetchInterval: 5000,
  });
  const [selected, S] = useState(null),
    [err, E] = useState("");
  async function decision(a, approve) {
    try {
      await api(lang + "/decision", { id: a.id, approve });
      q.refetch();
    } catch (e) {
      E(e.message);
    }
  }
  return (
    <>
      <h1>Adjudication</h1>
      {err && <p className="error">{err}</p>}
      {q.error && <p className="error">{q.error.message}</p>}
      <section className="panel">
        <h2>Qualification review</h2>
        {q.data?.attempts.map((a, i) => (
          <div className="attempt" key={a.id}>
            <strong>
              Attempt {q.data.attempts.length - i} · {a.decision}
            </strong>
            <p>
              {annotatorLabels.one}: {a.one} · {annotatorLabels.two}: {a.two}
            </p>
            <p>
              κ ={" "}
              {a.calculated
                ? a.score === null
                  ? "Undefined"
                  : Number(a.score).toFixed(3)
                : "Pending"}
            </p>
            {i === 0 && (
              <>
                <button
                  className="primary"
                  disabled={
                    !a.calculated ||
                    a.score === null ||
                    a.score < 0.65 ||
                    a.decision !== "pending"
                  }
                  onClick={() => decision(a, true)}
                >
                  Approve
                </button>
                <button
                  disabled={!a.calculated || a.decision !== "pending"}
                  onClick={() => decision(a, false)}
                >
                  Require retraining
                </button>
              </>
            )}
          </div>
        ))}
      </section>
      <section className="panel">
        <h2>Flagged pairs</h2>
        {q.data?.flagged.map((p) => (
          <button key={p.id} onClick={() => S(p)}>
            {p.external_id} · {p.source.slice(0, 60)}
          </button>
        ))}
      </section>
      {selected && (
        <Editor
          key={selected.id}
          pair={selected}
          draftKey={"review:" + lang + selected.id}
          initial={{ errors: selected.errors, confidence: selected.confidence }}
          save={async (record) => {
            await api(lang + "/adjudicate", { id: selected.id, record });
            S(null);
            q.refetch();
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={qc}>
    <App />
  </QueryClientProvider>,
);
