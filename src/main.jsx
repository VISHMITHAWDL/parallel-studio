import { Management, Comparison } from './Research.jsx';
import Icon from './ui/Icon.jsx';
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useParams,
  useNavigate,
  useLocation,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createClient } from '@supabase/supabase-js';
import { categories, colors, defaultSeverity, languages, validateAnnotation } from './domain.js';
import './style.css';
const config = await fetch('/api/auth-config').then((r) => r.json());
const auth = createClient(config.url, config.key);
const qc = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: true } } });
async function api(path, body, accessToken) {
  const token = accessToken ?? (await auth.auth.getSession()).data.session?.access_token;
  const r = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: 'Bearer ' + (token || ''),
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await r.text();
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    throw Error('API ' + r.status + ' at ' + path + ': ' + raw.slice(0, 160));
  }
  if (!r.ok) throw Error(d.error || d.message || 'Request failed');
  return d;
}
function App() {
  const location = useLocation();
  const [role, setRole] = useState(null);
  const [ready, setReady] = useState(false);
  const [err, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let version = 0;
    let userId = null;
    // Supabase supplies INITIAL_SESSION as well as sign-in, refresh and sign-out.
    // Use the event's token directly so only the latest session can set the role.
    const { data } = auth.auth.onAuthStateChange((event, session) => {
      const request = ++version;
      const nextId = session?.user?.id ?? null;
      if (!session || nextId !== userId) {
        qc.clear();
        userId = nextId;
        setRole(null);
        setEmail('');
        setPassword('');
        setError('');
        setReady(!session);
      }
      if (!session) {
        setBusy(false);
        return;
      }
      api('session', undefined, session.access_token)
        .then(({ role }) => {
          if (request !== version) return;
          setRole(role);
          setError('');
        })
        .catch((error) => {
          if (request !== version) return;
          setRole(null);
          setError(error.message);
        })
        .finally(() => {
          if (request !== version) return;
          setReady(true);
          setBusy(false);
        });
    });
    return () => {
      ++version;
      data.subscription.unsubscribe();
    };
  }, []);

  async function logout() {
    try {
      const { error } = await auth.auth.signOut();
      if (error) throw error;
    } catch (error) {
      window.alert('Sign out failed. ' + error.message);
    }
  }

  if (!ready) return <main>Loading…</main>;
  if (!role) {
    // Replace the previous account's route and edit parameters, keeping the language.
    const lang = location.pathname.split('/')[1];
    const home = '/' + (Object.hasOwn(languages, lang) ? lang : 'en-si') + '/overview';
    if (
      (location.pathname !== '/' && location.pathname !== home) ||
      location.search ||
      location.hash ||
      location.state
    ) {
      return <Navigate replace to={home} />;
    }
    return (
      <div className="login">
        <Brand />
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setError('');
            try {
              const { error } = await auth.auth.signInWithPassword({ email, password });
              if (error) throw error;
            } catch (error) {
              setError(error.message);
              setBusy(false);
            }
          }}
        >
          <h1>Welcome back</h1>
          <p>Sign in to your research account.</p>
          <label>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Password
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {err && <p className="error">{err}</p>}
          <button className="primary" disabled={busy}>
            Sign in <Icon name="ArrowRight" />
          </button>
        </form>
      </div>
    );
  }
  const shell = <Shell role={role} logout={logout} />;
  return (
    <Routes>
      <Route path="/:lang/:page" element={shell} />
      <Route path="*" element={shell} />
    </Routes>
  );
}
const pageLabels = {
  overview: 'Overview',
  admin: 'Dataset management',
  review: 'Adjudication',
  trial: 'Trial',
  agreement: 'IRA TASK',
  evaluation: 'Evaluation',
};
const annotatorLabels = { one: 'ANNOTATOR 01', two: 'ANNOTATOR 02' };

const navIcons = {
  overview: 'LayoutDashboard',
  trial: 'FlaskConical',
  agreement: 'UsersRound',
  evaluation: 'ClipboardCheck',
  admin: 'Database',
  review: 'Scale',
};
const accountNames = {
  ...annotatorLabels,
  team: 'Evaluation team',
  admin: 'Administrator',
  adjudicator: 'Adjudicator',
};
const initials = { one: 'A1', two: 'A2', team: 'ET', admin: 'AD', adjudicator: 'AJ' };
function Brand() {
  return (
    <div className="brand">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M2 23 10 5Q11 3 13 3H20L12 21Q11 23 9 23Z" fill="#5eead4" />
        <path d="M12 29 20 11Q21 9 23 9H30L22 27Q21 29 19 29Z" fill="#14b8a6" />
      </svg>
      <div>
        Parallel Studio<small>Annotation Lab</small>
      </div>
    </div>
  );
}
function Sidebar({ lang, page, links, role, logout, compact, toggle }) {
  const [menu, setMenu] = useState(false);
  const navigate = useNavigate();
  const action = compact ? 'Expand sidebar' : 'Collapse sidebar';
  return (
    <aside>
      <div className="sidebar-top">
        <Brand />
        <button type="button" className="rail-toggle" title={action} aria-label={action} onClick={toggle}>
          <Icon name={compact ? 'PanelLeftOpen' : 'PanelLeftClose'} />
        </button>
        <button
          type="button"
          className="mobile-menu"
          aria-label="Navigation menu"
          aria-expanded={menu}
          aria-controls="sidebar-body"
          onClick={() => setMenu(!menu)}
        >
          <Icon name={menu ? 'X' : 'Menu'} size={22} />
        </button>
      </div>
      <div id="sidebar-body" className={menu ? 'open' : ''}>
        <label className="language-select">
          <span className="side-caption">Language pair</span>
          <span className="select-wrap" title={languages[lang]}>
            <Icon name="Languages" />
            <select
              aria-label="Language pair"
              value={lang}
              onChange={(e) => {
                navigate('/' + e.target.value + '/' + page);
                setMenu(false);
              }}
            >
              {Object.entries(languages).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <Icon name="ChevronDown" size={16} />
          </span>
        </label>
        <nav aria-label="Workspace">
          <div className="side-caption">Workspace</div>
          {links.map((x) => (
            <Link
              key={x}
              className={page === x ? 'active' : ''}
              aria-current={page === x ? 'page' : undefined}
              title={pageLabels[x]}
              aria-label={pageLabels[x]}
              onClick={() => setMenu(false)}
              to={'/' + lang + '/' + x}
            >
              <Icon name={navIcons[x]} size={19} />
              <span>{pageLabels[x]}</span>
            </Link>
          ))}
        </nav>
        <div className="account">
          <div className="avatar" title={accountNames[role]} aria-hidden="true">
            {initials[role]}
          </div>
          <span>{accountNames[role]}</span>
          <button type="button" title="Sign out" aria-label="Sign out" onClick={logout}>
            <Icon name="LogOut" />
          </button>
        </div>
      </div>
    </aside>
  );
}

function Shell({ role, logout }) {
  const p = useParams();
  const lang = languages[p.lang] ? p.lang : 'en-si';
  const page = p.page || 'overview';
  const nav = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const isTask = ['trial', 'agreement', 'evaluation'].includes(page);
  const edit = (isTask && params.get('edit')) || null;
  const listPage =
    isTask && params.has('completed')
      ? Math.min(999999, Math.max(1, parseInt(params.get('completed'), 10) || 1))
      : null;
  const back =
    edit || listPage
      ? '/' +
        lang +
        '/' +
        page +
        (edit && listPage ? '?' + new URLSearchParams([...params].filter(([k]) => k !== 'edit')) : '')
      : '/' + lang + '/overview';
  const [notice, setNotice] = useState('');
  useEffect(() => {
    setNotice(location.state?.notice || '');
    if (location.state?.notice) {
      const timer = setTimeout(() => setNotice(''), 3500);
      return () => clearTimeout(timer);
    }
  }, [location.key]);
  const [resetVersion, setResetVersion] = useState(0);
  function refreshAfterClear() {
    // Reset cached results for every language and discard previous upload form state.
    qc.resetQueries();
    setResetVersion((v) => v + 1);
  }
  const links =
    role === 'admin'
      ? ['overview', 'admin']
      : role === 'adjudicator'
        ? ['overview', 'review']
        : role === 'team'
          ? ['overview', 'evaluation']
          : ['overview', 'trial', 'agreement'];

  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem('studio-compact') === 'true';
    } catch {
      return false;
    }
  });
  function toggle() {
    setCompact(!compact);
    try {
      localStorage.setItem('studio-compact', String(!compact));
    } catch {}
  }
  // Old browser history or a bookmark can point to another role's workspace.
  if (!links.includes(page)) return <Navigate replace to={'/' + lang + '/overview'} />;
  return (
    <div className={compact ? 'shell compact' : 'shell'}>
      <Sidebar {...{ lang, page, links, role, logout, compact, toggle }} />
      <main>
        <header>
          {page === 'overview' ? (
            <div className="crumb">
              <Icon name="LayoutDashboard" />
              Overview
            </div>
          ) : (
            <Link to={back}>
              <Icon name="ArrowLeft" size={16} />
              Back
            </Link>
          )}
          <span>
            <Icon name="Languages" size={17} />
            {languages[lang]}
          </span>
        </header>
        {notice && (
          <div className="save-notice" role="status">
            {notice}
          </div>
        )}
        {page === 'overview' ? (
          <Overview lang={lang} links={links} />
        ) : page === 'admin' ? (
          <Admin key={lang + resetVersion} lang={lang} />
        ) : page === 'review' ? (
          <Review key={lang} lang={lang} />
        ) : edit || listPage ? (
          <History
            key={lang + page + role + location.search}
            lang={lang}
            stage={page}
            role={role}
            page={listPage}
            edit={edit}
          />
        ) : (
          <Work key={lang + page + role} lang={lang} stage={page} role={role} />
        )}
        {role === 'admin' && <ClearAllData key={page + lang} onCleared={refreshAfterClear} />}
      </main>
    </div>
  );
}

function Overview({ lang, links }) {
  const q = useQuery({
    queryKey: [lang, 'overview'],
    queryFn: () => api(lang + '/overview'),
    refetchInterval: 10000,
  });
  return (
    <>
      <div className="eyebrow">WORKSPACE</div>
      <h1>Research overview</h1>
      {links.includes('trial') ? (
        <p>
          First complete the <Link to={'/' + lang + '/trial'}>{pageLabels.trial}</Link>, then move to the{' '}
          <Link to={'/' + lang + '/agreement'}>{pageLabels.agreement}</Link>.
        </p>
      ) : (
        <div className="grid">
          {links
            .filter((x) => x !== 'overview')
            .map((x) => (
              <Link className="panel tile" key={x} to={'/' + lang + '/' + x}>
                <h2>
                  <Icon name={navIcons[x]} />
                  {pageLabels[x]}
                </h2>
                <Icon name="ArrowRight" />
              </Link>
            ))}
        </div>
      )}
      {q.error && <p className="error">{q.error.message}</p>}
      <Progress loading={q.isLoading} data={q.data?.progress} />
    </>
  );
}

function percent(amount, total) {
  if (!total || !amount) return '0%';
  const n = (100 * amount) / total;
  if (n < 0.1) return '<0.1%';
  if (n > 99.9 && n < 100) return '>99.9%';
  return Number(n.toFixed(1)) + '%';
}
const widthFor = (count, total) => (total ? Math.min(100, (100 * count) / total) : 0) + '%';
const countLabel = (n) => Number(n).toLocaleString('en-US');

function Progress({ data = [], loading = false }) {
  const total = data.reduce((n, row) => n + Number(row.total), 0);
  const finished = data.reduce((n, row) => n + Number(row.finished), 0);
  return (
    <section className="panel progress-panel" aria-label="Evaluation progress" aria-busy={loading}>
      <div className="progress-head">
        <h2>
          <Icon name="ChartNoAxesColumn" size={21} />
          Evaluation progress
        </h2>
        {total > 0 && (
          <div className="overall">
            <strong>
              {countLabel(finished)} / {countLabel(total)}
            </strong>{' '}
            finished
            <span>{percent(finished, total)}</span>
          </div>
        )}
      </div>
      {loading ? <p role="status">Loading progress…</p> : !data.length && <p>No evaluation dataset yet.</p>}
      {data.map(({ batch, total, finished, flagged, discarded }) => {
        const remaining = total - finished - flagged;
        return (
          <div className="progressrow" key={batch}>
            <div className="progress-title">
              <strong>Dataset {batch}</strong>
              <span>{countLabel(total)} pairs</span>
            </div>
            <div className="track" aria-hidden="true">
              <i style={{ width: widthFor(finished, total) }} />
              <b style={{ width: widthFor(flagged, total) }} />
            </div>
            {discarded > 0 && (
              <small>{discarded} discarded · counted as finished, excluded from benchmark</small>
            )}
            <div className="metrics">
              {[
                [finished, 'Finished'],
                [flagged, 'Flagged'],
                [remaining, 'Remaining'],
              ].map(([value, label]) => (
                <span key={label}>
                  <i aria-hidden="true" />
                  {label} <strong>{countLabel(value)}</strong> ({percent(value, total)})
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
function ClearAllData({ onCleared }) {
  const dialog = useRef(null);
  const pending = useRef(false);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const phrase = 'CLEAR ALL';

  function open() {
    setConfirmation('');
    setDone(false);
    setError('');
    dialog.current.showModal();
    dialog.current.querySelector('input').focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current || confirmation !== phrase) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await api('admin/clear-all', { confirmation });
      if (!result?.ok || result.cleared !== 'all-languages') throw new Error('Unexpected response');
      dialog.current?.close();
      setDone(true);
      onCleared();
    } catch {
      setError('Could not confirm the reset. Refresh the dashboard to check the data before trying again.');
    } finally {
      setConfirmation('');
      setBusy(false);
      pending.current = false;
    }
  }

  return (
    <section
      className="panel"
      aria-labelledby="reset-title"
      style={{ borderColor: '#efc8cc', marginTop: 32 }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 id="reset-title" style={{ margin: 0, textTransform: 'none' }}>
            Reset all language pairs
          </h2>
          <p style={{ margin: 0 }}>
            Permanently delete all uploaded datasets and annotation work across every language pair.
          </p>
        </div>
        <button type="button" aria-haspopup="dialog" onClick={open} className="danger">
          <Icon name="Trash2" size={16} />
          Clear all data
        </button>
      </div>
      {done && (
        <p role="status" style={{ color: '#08685f', marginBottom: 0 }}>
          All research data cleared. You can upload new datasets for any language pair.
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
          width: 'min(500px, 92vw)',
          border: 0,
          borderRadius: 16,
          padding: 26,
          color: '#172334',
          boxShadow: '0 16px 80px #14233345',
          maxHeight: '90vh',
          overflow: 'auto',
        }}
      >
        <form onSubmit={submit}>
          <h2 id="confirm-title" style={{ textTransform: 'none', fontSize: 22 }}>
            Clear all research data?
          </h2>
          <p id="reset-scope">
            This permanently deletes datasets, uploads, annotations, scores, attempts, approvals, flags and
            history for <strong>all three language pairs</strong> across Trial, IRA TASK and Evaluation.
          </p>
          <p>Database tables, language options and user accounts will remain.</p>
          <p className="danger">
            <strong>This cannot be undone.</strong> Back up any data you need first.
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
            style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 10, marginTop: 22 }}
          >
            <button type="button" disabled={busy} onClick={() => dialog.current.close()}>
              Cancel
            </button>
            <button type="submit" className="destructive" disabled={busy || confirmation !== phrase}>
              {busy ? 'Clearing…' : 'Clear all data'}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

function Admin({ lang }) {
  const q = useQuery({
    queryKey: [lang, 'overview'],
    queryFn: () => api(lang + '/overview'),
    refetchInterval: 10000,
  });
  return (
    <>
      <h1>Dataset management</h1>
      <p>Import data and configure assessment sizes.</p>
      <div className="grid">
        {['trial', 'agreement', 'evaluation'].map((s) => (
          <Import
            key={lang + s}
            lang={lang}
            stage={s}
            d={q.data?.datasets.find((x) => x.stage === s)}
            refresh={q.refetch}
          />
        ))}
      </div>
      <Progress loading={q.isLoading} data={q.data?.progress} />
      {q.error && (
        <p role="alert" className="error">
          {q.error.message}
        </p>
      )}
      <Management
        lang={lang}
        data={q.data}
        api={api}
        refresh={async () => {
          qc.removeQueries({ queryKey: [lang], type: 'inactive' });
          await q.refetch();
        }}
      />
    </>
  );
}
function Import({ lang, stage, d, refresh }) {
  const [file, F] = useState(null),
    [count, C] = useState(''),
    [busy, B] = useState(false),
    [msg, M] = useState('');
  useEffect(() => {
    C(String(d?.sample_count ?? ''));
    F(null);
  }, [d?.id, d?.sample_count]);
  async function run(fn) {
    B(true);
    M('');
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
      f.onload = () => ok(f.result.split(',')[1]);
      f.onerror = no;
      f.readAsDataURL(file);
    });
    let x;
    if (content.length <= 1000000) {
      x = await api(lang + '/upload', { stage, content });
    } else {
      const uploadId = crypto.randomUUID(),
        chunkCount = Math.ceil(content.length / 1000000);
      if (chunkCount > 40) throw Error('File exceeds 30 MB limit');
      for (let index = 0; index < chunkCount; index++) {
        M(`Uploading part ${index + 1} of ${chunkCount}…`);
        await api(lang + '/upload-chunk', {
          uploadId,
          index,
          content: content.slice(index * 1000000, (index + 1) * 1000000),
        });
      }
      M('Importing dataset…');
      x = await api(lang + '/upload', { stage, uploadId, chunkCount });
    }
    M(`Imported ${x.count} pairs. ${x.warnings.length ? 'Skipped: ' + x.warnings.join(', ') : ''}`);
  }
  return (
    <section className="panel import">
      <h2>
        <Icon name={navIcons[stage]} />
        {pageLabels[stage]}
      </h2>
      <p>{d ? `${d.total} pairs imported` : 'Not imported'}</p>
      {!d ? (
        <>
          <input
            aria-label={pageLabels[stage] + ' dataset'}
            type="file"
            accept={stage === 'evaluation' ? '.zip' : '.csv'}
            onChange={(e) => F(e.target.files[0])}
          />
          <button className="primary" disabled={!file || busy} onClick={() => run(upload)}>
            <Icon name="Upload" size={16} />
            Upload dataset
          </button>
        </>
      ) : stage !== 'evaluation' ? (
        <>
          <label>
            Assessment size
            <input type="number" min="1" max={d.total} value={count} onChange={(e) => C(e.target.value)} />
          </label>
          <button
            disabled={busy}
            onClick={() =>
              confirm('Reset this assessment and change count?') &&
              run(() => api(lang + '/configure', { stage, count: Number(count) }))
            }
          >
            Save count
          </button>
          <button
            disabled={busy}
            onClick={() =>
              confirm('Reset this assessment?') && run(() => api(lang + '/configure', { stage }))
            }
          >
            <Icon name="RotateCcw" size={15} />
            Reset {pageLabels[stage]}
          </button>
          {stage === 'agreement' && (
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                confirm('Permanently clear all ' + pageLabels.agreement + ' attempts?') &&
                run(() => api(lang + '/configure', { stage, clear: true }))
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
const statusLabels = {
  pass: 'Legacy discard',
  no_error: 'No Error',
  discarded: 'Discarded',
  flagged: 'Flagged',
  annotated: 'Annotated',
};

function TaskActions({ previous, disabled }) {
  const navigate = useNavigate();
  return (
    <div className="task-actions">
      <button disabled={disabled || !previous} onClick={() => navigate('?edit=' + previous)}>
        <Icon name="ArrowLeft" size={16} />
        Previous
      </button>
      <button disabled={disabled} onClick={() => navigate('?completed=1')}>
        <Icon name="ListChecks" />
        See completed annotations
      </button>
    </div>
  );
}

function History({ lang, stage, role, page, edit }) {
  const navigate = useNavigate();
  const base = '/' + lang + '/' + stage;
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const filter = new URLSearchParams();
  for (const k of ['search', 'category', 'status']) if (params.get(k)) filter.set(k, params.get(k));
  const suffix = filter.size ? '&' + filter.toString() : '';
  const returnPath = page ? base + '?completed=' + page + suffix : base;
  const path = lang + '/' + stage;
  const goEdit = (id) => navigate(returnPath + (page ? '&' : '?') + 'edit=' + id);
  const query = useQuery({
    queryKey: [lang, stage, 'history', role, page, edit, suffix],
    queryFn: () => api(path + '/completed?' + (edit ? 'edit=' + edit : 'page=' + page + suffix)),
    refetchOnWindowFocus: !edit,
    refetchOnReconnect: !edit,
    gcTime: 0,
  });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, edit]);
  if (query.error)
    return (
      <section className="panel">
        <p role="alert" className="error">
          {query.error.message}
        </p>
        <button onClick={() => query.refetch()}>Retry</button>
        <button onClick={() => navigate(base)}>Return to workspace</button>
      </section>
    );
  if (!query.data) return <p role="status">Loading saved annotations…</p>;
  const { pair, previous, approved, attempt, rows, more } = query.data;

  async function save(record) {
    if (
      approved &&
      !confirm(
        'Saving a change will reopen IRA review and pause Evaluation until the adjudicator approves again. Continue?',
      )
    )
      return;
    setBusy(true);
    try {
      const result = await api(path + '/edit', {
        id: pair.id,
        attempt,
        annotationId: pair.annotation_id,
        revision: pair.revision,
        record,
        reopen: approved,
      });
      qc.removeQueries({ queryKey: [lang, stage, 'history'], type: 'inactive' });
      qc.invalidateQueries({ queryKey: [lang], refetchType: 'none' });
      const notice = result.reopened
        ? 'Changes saved. IRA TASK needs approval again.'
        : result.unchanged
          ? 'No changes to save.'
          : 'Changes saved.';
      navigate(returnPath, { replace: true, state: { notice } });
    } finally {
      setBusy(false);
    }
  }

  if (edit)
    return (
      <>
        <div className="eyebrow">
          {pageLabels[stage]} · Pair {pair.position}
          {pair.batch && ' · Dataset ' + pair.batch}
        </div>
        <div className="task-heading">
          <h1>Edit annotation</h1>
          <div className="task-actions">
            <button disabled={busy || !previous} onClick={() => goEdit(previous)}>
              <Icon name="ArrowLeft" size={16} />
              Previous
            </button>
            <button disabled={busy} onClick={() => navigate(base + '?completed=' + (page || 1) + suffix)}>
              <Icon name="ListChecks" />
              See completed annotations
            </button>
          </div>
        </div>
        <p>
          Change the category or score below. To replace a highlight, remove its error and select the text
          again.
        </p>
        {approved && (
          <p className="approval-note">
            Changing this approved IRA TASK will require adjudicator approval again.
          </p>
        )}
        <Editor
          key={pair.annotation_id}
          pair={pair}
          editing
          flag={stage === 'evaluation'}
          initial={{
            errors: pair.errors,
            confidence: pair.confidence,
            status: pair.status,
            flag_reason: pair.flag_reason || '',
          }}
          save={save}
          cancel={() => navigate(returnPath, { replace: true })}
        />
      </>
    );

  return (
    <>
      <div className="eyebrow">
        {pageLabels[stage]} · {annotatorLabels[role] ?? 'Evaluation team'}
      </div>
      <div className="task-heading">
        <h1>Completed annotations</h1>
        <button onClick={() => navigate(base)}>Return to workspace</button>
      </div>
      <form
        className="panel filters"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new URLSearchParams();
          for (const [k, v] of new FormData(e.currentTarget)) if (v.trim()) fields.set(k, v.trim());
          navigate('?completed=1' + (fields.size ? '&' + fields : ''));
        }}
      >
        <label>
          Search
          <input
            type="search"
            name="search"
            maxLength={180}
            defaultValue={params.get('search') || ''}
            placeholder="Pair ID, number or sentence"
          />
        </label>
        <label>
          Category
          <select name="category" defaultValue={params.get('category') || ''}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select name="status" defaultValue={params.get('status') || ''}>
            <option value="">All statuses</option>
            {Object.entries(statusLabels)
              .filter(([v]) => stage === 'evaluation' || v !== 'flagged')
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </label>
        <button className="primary">Search</button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.form.reset();
            navigate('?completed=1');
          }}
        >
          Clear
        </button>
      </form>
      <p>Most recently submitted first</p>
      {!rows.length && <section className="panel">No completed annotations on this page.</section>}
      {rows.map((item) => (
        <article key={item.annotation_id} className="panel saved-pair">
          <div className="task-heading">
            <div className="pair-meta">
              <strong>
                Pair {item.position} · {item.external_id}
                {item.batch && ' · Dataset ' + item.batch}
              </strong>
              <span className={'outcome ' + item.status}>{statusLabels[item.status]}</span>
              <span>
                Translation score <strong>{item.confidence == null ? '—' : item.confidence + '/100'}</strong>
              </span>
            </div>
            <button className="primary" onClick={() => goEdit(item.annotation_id)}>
              <Icon name="PencilLine" size={16} />
              Edit
            </button>
          </div>
          {item.flag_reason && <p>Flag reason · {item.flag_reason}</p>}
          <div className="pair-copy">
            {['source', 'target'].map((side) => (
              <div key={side}>
                <div className="eyebrow">{sentenceLabels[side]}</div>
                <div lang={lang.split('-')[side === 'source' ? 0 : 1]}>
                  {highlightedText(item[side], item.errors, side)}
                </div>
              </div>
            ))}
          </div>
          {!!item.errors.length && (
            <div className="pair-meta saved-errors">
              {item.errors.map((error, i) => (
                <span key={i}>
                  <i className="dot" style={{ background: colors[categories.indexOf(error.category)] }} />
                  {error.category} · {error.severity}
                </span>
              ))}
            </div>
          )}
        </article>
      ))}
      <div className="task-actions">
        <button disabled={page <= 1} onClick={() => navigate('?completed=' + (page - 1) + suffix)}>
          Newer
        </button>
        <span>Page {page}</span>
        <button disabled={!more} onClick={() => navigate('?completed=' + (page + 1) + suffix)}>
          Older
        </button>
      </div>
    </>
  );
}

function highlightedText(text, errors, side) {
  const marks = errors
    .flatMap((error) =>
      error.spans
        .filter((span) => span.side === side)
        .map((span) => ({ ...span, color: colors[categories.indexOf(error.category)] })),
    )
    .sort((a, b) => a.start - b.start);
  const output = [];
  let pos = 0;
  for (const m of marks) {
    output.push(
      text.slice(pos, m.start),
      <mark key={m.start} style={{ background: m.color }}>
        {text.slice(m.start, m.end)}
      </mark>,
    );
    pos = m.end;
  }
  output.push(text.slice(pos));
  return output;
}

function Work({ lang, stage, role }) {
  const key = [lang, stage, 'work', role];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api(lang + '/' + stage + '/work'),
    refetchInterval: (query) => {
      const work = query.state.data;
      return work?.locked || work?.pairs?.length === 0 ? 3000 : false;
    },
  });
  const d = q.data;
  const assessment = stage === 'trial' || stage === 'agreement';
  // The button belongs to the last successful submission in this visit.
  // Returning to an already finished attempt needs no acknowledgement.
  const [submitting, setSubmitting] = useState(false);
  const [pendingFinish, setPendingFinish] = useState(null);
  const [evaluationAcknowledged, setEvaluationAcknowledged] = useState(false);
  useEffect(() => {
    setPendingFinish(null);
    setEvaluationAcknowledged(false);
  }, [d?.attempt, d?.locked]);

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

  if (!d.pairs.length) {
    // The client prefetches a few pairs at a time. An empty buffer alone
    // does not prove the whole sample was submitted.
    if (assessment && !(d.total > 0 && d.done >= d.total)) {
      return <p role="status">Checking progress…</p>;
    }
    const showButton = assessment
      ? pendingFinish !== null && pendingFinish === d.attempt
      : !evaluationAcknowledged;
    return (
      <>
        <div className="empty panel">
          {!showButton && <Icon name="CircleCheck" size={36} />}
          {showButton ? (
            <button
              className="primary"
              onClick={() => (assessment ? setPendingFinish(null) : setEvaluationAcknowledged(true))}
            >
              Complete
            </button>
          ) : (
            <h2 role="status" style={{ textTransform: 'none', margin: 0 }}>
              {assessment ? 'You have completed the ' + pageLabels[stage] + '.' : 'You have completed.'}
            </h2>
          )}
        </div>
        <TaskActions previous={d.previous} />
      </>
    );
  }

  const pair = d.pairs[0];
  async function save(record) {
    setSubmitting(true);
    let result;
    try {
      result = await api(lang + '/' + stage + '/save', { id: pair.id, attempt: d.attempt, record });
    } finally {
      setSubmitting(false);
    }
    if (assessment && !result.duplicate && d.done + 1 === d.total) {
      setPendingFinish(d.attempt);
    }
    qc.setQueryData(key, (old) => {
      if (old?.attempt !== d.attempt || old?.pairs?.[0]?.id !== pair.id) return old;
      return { ...old, previous: result.annotationId, done: old.done + 1, pairs: old.pairs.slice(1) };
    });
    q.refetch();
  }

  return (
    <>
      <div className="eyebrow">{pageLabels[stage]}</div>
      <div className="task-heading">
        <h1>Annotation workspace</h1>
        <TaskActions previous={d.previous} disabled={submitting} />
      </div>
      <div className="work-progress">
        <div>
          <span>
            {d.done} / {d.total} submitted{pair.batch && ` · Dataset ${pair.batch} · ${pair.category}`}
          </span>
          <strong>{percent(d.done, d.total)}</strong>
        </div>
        <div className="track">
          <i style={{ width: widthFor(d.done, d.total) }} />
        </div>
      </div>
      <Editor
        key={String(d.attempt) + ':' + pair.id}
        pair={pair}
        draftKey={[role, lang, stage, d.attempt, pair.id].join(':')}
        flag={stage === 'evaluation'}
        save={save}
      />
    </>
  );
}

const sentenceLabels = { source: 'Source Sentence', target: 'Target Sentence' };

function TranslationScore({ score, onChange, disabled }) {
  const id = React.useId();
  return (
    <section className="panel score" aria-labelledby={id + '-title'}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <h2 id={id + '-title'} style={{ margin: 0 }}>
          <Icon name="Gauge" />
          Translation Score
        </h2>
        <output htmlFor={id}>{score ?? '—'} / 100</output>
      </div>
      <p id={id + '-hint'} style={{ margin: '4px 0 6px', fontSize: 14 }}>
        Required for all outcomes except Discard. Rate the whole translation.
      </p>
      <input
        id={id}
        type="number"
        placeholder="Enter a score from 1 to 100"
        min="1"
        max="100"
        step="1"
        inputMode="numeric"
        value={score ?? ''}
        aria-labelledby={id + '-title'}
        aria-describedby={id + '-hint'}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.valueAsNumber)}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#53667a', fontSize: 13 }}>
        <span>1 · Poor</span>
        <span>100 · Excellent</span>
      </div>
    </section>
  );
}

function Editor({ pair, draftKey, flag, save, initial, editing = false, cancel }) {
  const { lang = 'en-si' } = useParams();
  const key = 'studio-draft:' + draftKey;
  function read() {
    if (editing) return initial;
    const fallback = initial || { errors: [], confidence: null };
    try {
      const v = JSON.parse(localStorage.getItem(key));
      if (!v) return fallback;
      return v.manualScore ? v : { ...v, confidence: null };
    } catch {
      return fallback;
    }
  }
  const [draft, D] = useState(read);
  const [cat, C] = useState(categories[0]);
  const [spans, S] = useState([]);
  const [busy, B] = useState(false);
  const [err, E] = useState('');
  const refs = { source: useRef(null), target: useRef(null) };
  useEffect(() => {
    if (!editing) {
      try {
        localStorage.setItem(key, JSON.stringify({ ...draft, manualScore: true }));
      } catch {}
    }
  }, [draft, key, editing]);
  function changeCategory(index, category) {
    const errors = draft.errors.map((item, i) =>
      i === index ? { ...item, category, severity: defaultSeverity(category) } : item,
    );
    D({ ...draft, errors });
    E('');
  }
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
    S((old) => [...old.filter((x) => x.side !== side), { side, start, end: start + text.length, text }]);
  }
  function clearSelection() {
    window.getSelection()?.removeAllRanges();
    S([]);
    E('');
  }

  function add() {
    const errors = [...draft.errors, { category: cat, severity: defaultSeverity(cat), spans }];
    try {
      validateAnnotation(pair, { status: 'annotated', errors });
      D(
        editing && ['no_error', 'discarded', 'pass'].includes(draft.status)
          ? { ...draft, errors, status: 'annotated' }
          : { ...draft, errors },
      );
      clearSelection();
    } catch (e) {
      E(e.message);
    }
  }

  async function submit(status) {
    if (spans.length) {
      E('Add the highlighted error or clear the selection before submitting.');
      return;
    }
    if (status === 'pass') {
      E('Choose No Error or Discard for this legacy record.');
      return;
    }
    if (
      status !== 'discarded' &&
      (!Number.isInteger(draft.confidence) || draft.confidence < 1 || draft.confidence > 100)
    ) {
      E('Enter a translation score from 1 to 100 for this sentence pair.');
      return;
    }
    const empty = ['no_error', 'discarded'].includes(status);
    if (
      status === 'discarded' &&
      !confirm('Discard this unusable pair? Its score and errors will be excluded.')
    )
      return;
    if (
      status === 'no_error' &&
      !confirm(
        draft.errors.length
          ? 'Remove all recorded errors and mark No Error?'
          : 'Confirm that the translation has no errors?',
      )
    )
      return;
    B(true);
    E('');
    try {
      const record = {
        confidence: status === 'discarded' ? null : draft.confidence,
        status,
        errors: empty ? [] : draft.errors,
        flag_reason: status === 'flagged' ? draft.flag_reason?.trim() || null : null,
      };
      validateAnnotation(pair, record, flag);
      await save(record);
      if (!editing) {
        try {
          localStorage.removeItem(key);
        } catch {}
      }
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }

  // The existing API and saved drafts use "confidence" for the single pair-level score.
  return (
    <div className="editor">
      <div>
        {['source', 'target'].map((side) => (
          <section className="panel sentence" key={side}>
            <div className="sentence-heading">
              <span className="eyebrow">{sentenceLabels[side]}</span>
              <span>{languages[lang]?.split(' → ')[side === 'source' ? 0 : 1]}</span>
            </div>
            <div
              lang={lang.split('-')[side === 'source' ? 0 : 1]}
              ref={refs[side]}
              onMouseUp={() => select(side)}
              onKeyUp={() => select(side)}
              tabIndex={0}
            >
              {highlightedText(pair[side], draft.errors, side)}
            </div>
          </section>
        ))}
        <TranslationScore
          score={draft.confidence}
          disabled={busy}
          onChange={(score) => {
            E('');
            D((prev) => ({ ...prev, confidence: score }));
          }}
        />
        <section className="panel">
          <h2 style={{ marginBottom: 0 }}>
            <Icon name="ListChecks" />
            Recorded Errors <small>{draft.errors.length}</small>
          </h2>
          {draft.errors.map((e, i) => (
            <div className="errorrow" key={i}>
              <span style={{ background: colors[categories.indexOf(e.category)] }} className="dot" />
              {editing ? (
                <select
                  aria-label={'Category for error ' + (i + 1)}
                  value={e.category}
                  disabled={busy}
                  onChange={(ev) => changeCategory(i, ev.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              ) : (
                <strong>{e.category}</strong>
              )}
              <span>{e.severity}</span>
              <button
                disabled={busy}
                onClick={() => D({ ...draft, errors: draft.errors.filter((_, j) => i !== j) })}
              >
                Remove
              </button>
            </div>
          ))}
        </section>
      </div>
      <div className="controls">
        <section className="panel">
          <h2 id="error-category-title">
            <Icon name="Highlighter" />
            Select Error Category
          </h2>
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
          <p className="severity-row">
            Severity <strong className={'severity ' + defaultSeverity(cat)}>{defaultSeverity(cat)}</strong>
          </p>
          {!spans.length && (
            <div className="selection-hint">
              <Icon name="MousePointer2" size={16} />
              {cat === 'Addition'
                ? 'Select the added text in the target sentence.'
                : cat === 'Omission'
                  ? 'Select the omitted text in the source sentence.'
                  : 'Select the error in one or both sentences.'}
            </div>
          )}
          {spans.map((s) => (
            <p key={s.side} style={{ overflowWrap: 'anywhere' }}>
              <strong>{sentenceLabels[s.side]}</strong>
              <br />
              {s.text}
            </p>
          ))}
          <div className="selection-actions" role="group" aria-label="Selection actions">
            <button type="button" onClick={add} disabled={!spans.length || busy}>
              + Add error
            </button>
            <button
              type="button"
              onClick={clearSelection}
              disabled={!spans.length || busy}

              title="Clear pending highlights from both sentences"
            >
              <Icon name="Eraser" size={15} />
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
          {flag && (!editing || draft.status === 'flagged') && (
            <label className="flag-field">
              Flag reason (optional)
              <textarea
                rows="2"
                maxLength="1000"
                placeholder="What should the adjudicator check?"
                disabled={busy}
                value={draft.flag_reason || ''}
                onChange={(ev) => D({ ...draft, flag_reason: ev.target.value })}
              />
            </label>
          )}
          {editing ? (
            <>
              <label className="edit-outcome">
                Annotation status
                <select
                  disabled={busy}
                  value={draft.status}
                  onChange={(e) => D({ ...draft, status: e.target.value })}
                >
                  <option value="annotated">Annotated</option>
                  <option value="no_error">No Error</option>
                  <option value="discarded">Discarded</option>
                  {draft.status === 'pass' && (
                    <option disabled value="pass">
                      Legacy discard · choose outcome
                    </option>
                  )}
                  {flag && <option value="flagged">Flagged for adjudication</option>}
                </select>
              </label>
              <button className="primary" disabled={busy} onClick={() => submit(draft.status)}>
                {busy ? 'Saving…' : 'Save changes'}
              </button>
              <button disabled={busy} onClick={cancel}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                className="primary"
                disabled={busy || !draft.errors.length}
                onClick={() => submit('annotated')}
              >
                {busy ? 'Saving…' : 'Submit & next →'}
              </button>
              <button disabled={busy} onClick={() => submit('no_error')}>
                No Error
              </button>
              <button disabled={busy} onClick={() => submit('discarded')}>
                <Icon name="Archive" size={16} />
                Discard
              </button>
              {flag && (
                <button disabled={busy} onClick={() => submit('flagged')} className="flag">
                  <Icon name="Flag" size={16} />
                  Flag for adjudication
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Review({ lang }) {
  const q = useQuery({
    queryKey: [lang, 'review'],
    queryFn: () => api(lang + '/review'),
    refetchInterval: 5000,
  });
  const [selected, S] = useState(null),
    [err, E] = useState('');
  const [compare, setCompare] = useState(null);
  async function decision(a, approve) {
    E('');
    try {
      await api(lang + '/decision', { id: a.id, approve, revision: a.revision });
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
        <h2>
          <Icon name="Scale" />
          Qualification review
        </h2>
        {q.data?.attempts.length === 0 && <p>No IRA attempts yet.</p>}
        {q.data?.attempts.map((a, i) => (
          <div className="attempt" key={a.id}>
            <strong>
              Attempt {q.data.attempts.length - i} · {a.decision}
            </strong>
            <p>
              {annotatorLabels.one}: {a.one} · {annotatorLabels.two}: {a.two}
            </p>
            <p>
              Cohen’s κ{' '}
              <strong>
                {a.calculated ? (a.score === null ? 'Undefined' : Number(a.score).toFixed(4)) : 'Pending'}
              </strong>{' '}
              · Threshold <strong>{a.threshold}</strong>
              {a.calculated &&
                a.score !== null &&
                (a.score >= a.threshold ? ' · Threshold met' : ' · Below threshold')}
            </p>
            {a.calculated && (
              <button onClick={() => setCompare(compare === a.id ? null : a.id)}>
                {compare === a.id ? 'Hide comparison' : 'Compare annotations'}
              </button>
            )}
            {compare === a.id && a.calculated && (
              <Comparison
                key={a.id + a.revision}
                api={api}
                lang={lang}
                attempt={a}
                highlight={highlightedText}
              />
            )}
            {i === 0 && (
              <>
                <button
                  className="primary"
                  disabled={
                    !a.calculated || a.score === null || a.score < a.threshold || a.decision !== 'pending'
                  }
                  onClick={() => decision(a, true)}
                >
                  Approve
                </button>
                <button
                  disabled={!a.calculated || a.decision !== 'pending'}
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
        <h2>
          <Icon name="Flag" />
          Flagged pairs
        </h2>
        {q.data?.flagged.length === 0 && <p>No flagged pairs to review.</p>}
        {q.data?.flagged.map((p) => (
          <button key={p.id} onClick={() => S(p)}>
            {p.external_id} · {p.source.slice(0, 60)}
            {p.flag_reason ? ' · ' + p.flag_reason.slice(0, 70) : ''}
          </button>
        ))}
      </section>
      {selected?.flag_reason && <p className="approval-note">Flag reason · {selected.flag_reason}</p>}
      {selected && (
        <Editor
          key={selected.id + ':' + selected.revision}
          pair={selected}
          draftKey={'review:' + lang + selected.id + ':' + selected.revision}
          initial={{ errors: selected.errors, confidence: selected.confidence }}
          save={async (record) => {
            await api(lang + '/adjudicate', { id: selected.id, record, revision: selected.revision });
            S(null);
            q.refetch();
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={qc}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
