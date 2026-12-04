'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { HomeDashboard, HomeProject } from '@asserta/contracts';
import { Dashboard, ProjectTable, planLink } from './dashboard';
import { Icon, StateBlock, type ViewState } from './state';
import { useShellPreferences } from './theme';
type Plan = {
  project: { id: string; code: string; name: string };
  tasks: { id: string; name: string; status: string; priority: string; progress: number | null }[];
};
type LoadResult =
  | { state: ViewState }
  | { data: HomeDashboard; projects: HomeProject[]; plan: Plan | null; q: string; status: string }
  | null;
const links = [
  ['Inicio', '/'],
  ['Proyectos', '/projects'],
  ['Cartera', null],
  ['Recursos', null],
  ['Horas', null],
  ['Costes', null],
  ['Plantillas', null],
  ['Notificaciones', null],
  ['Importar / Exportar', null],
  ['Administración', null],
  ['Auditoría', null],
  ['Integraciones', null],
] as const;
function responseState(status: number): ViewState {
  return status === 401
    ? 'sesion'
    : status === 403 || status === 404
      ? 'sinpermiso'
      : status === 409
        ? 'conflicto'
        : status === 202
          ? 'pendiente'
          : 'error';
}
const subscribeMobile = (changed: () => void) => {
  const media = window.matchMedia('(max-width:759px)');
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
};
const isMobile = () => window.matchMedia('(max-width:759px)').matches;
export function Workspace({
  view,
  projectId,
}: {
  view: 'home' | 'projects' | 'plan';
  projectId?: string;
}) {
  const mobile = useSyncExternalStore(subscribeMobile, isMobile, () => false);
  const router = useRouter(),
    prefs = useShellPreferences(),
    [data, setData] = useState<HomeDashboard | null>(null),
    [state, setState] = useState<ViewState | null>('cargando'),
    [projects, setProjects] = useState<HomeProject[]>([]),
    [plan, setPlan] = useState<Plan | null>(null),
    [filter, setFilter] = useState({ q: '', status: 'open' }),
    [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    request = useRef<AbortController | null>(null),
    loggingOut = useRef(false);
  const closeDrawer = () => {
    drawer.current?.close();
  };
  useEffect(() => {
    const media = window.matchMedia('(max-width:759px)');
    const resized = () => {
      if (!media.matches) drawer.current?.close();
    };
    media.addEventListener('change', resized);
    return () => media.removeEventListener('change', resized);
  }, []);
  const toggleNav = useCallback(() => {
    if (window.matchMedia('(max-width:759px)').matches) {
      if (drawer.current?.open) drawer.current.close();
      else {
        drawer.current?.showModal();
        setDrawerOpen(true);
      }
    } else prefs.setCollapsed(!prefs.collapsed);
  }, [prefs]);
  const load = useCallback(
    async (q = '', status = 'open'): Promise<LoadResult> => {
      if (loggingOut.current) return null;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      try {
        const home = await fetch('/api/v1/me/home?' + new URLSearchParams({ q, status }), {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return null;
        if (home.status !== 200) {
          return { state: responseState(home.status) };
        }
        const dashboard = (await home.json()) as HomeDashboard;
        let projectList: HomeProject[] = [],
          projectPlan: Plan | null = null;
        if (view === 'projects') {
          const result = await fetch('/api/v1/projects', {
            cache: 'no-store',
            signal: controller.signal,
          });
          if (controller.signal.aborted) return null;
          if (result.status !== 200) {
            return { state: responseState(result.status) };
          }
          projectList = (await result.json()) as HomeProject[];
        }
        if (view === 'plan' && projectId) {
          const root = '/api/v1/projects/' + encodeURIComponent(projectId),
            result = await fetch(root, { cache: 'no-store', signal: controller.signal });
          if (controller.signal.aborted) return null;
          if (result.status !== 200) {
            return { state: responseState(result.status) };
          }
          const project = (await result.json()) as Plan['project'],
            tasks = await fetch(root + '/tasks', { cache: 'no-store', signal: controller.signal });
          if (controller.signal.aborted) return null;
          if (tasks.status !== 200) {
            return { state: responseState(tasks.status) };
          }
          projectPlan = {
            project,
            tasks: ((await tasks.json()) as { tasks: Plan['tasks'] }).tasks,
          };
        }
        if (controller.signal.aborted) return null;
        return { data: dashboard, projects: projectList, plan: projectPlan, q, status };
      } catch {
        return controller.signal.aborted ? null : { state: 'error' };
      }
    },
    [view, projectId],
  );
  const apply = useCallback((result: LoadResult) => {
    if (!result) return;
    if ('state' in result) {
      setData(null);
      setPlan(null);
      setProjects([]);
      setState(result.state);
      return;
    }
    setFilter({ q: result.q, status: result.status });
    setData(result.data);
    setProjects(result.projects);
    setPlan(result.plan);
    setState(null);
  }, []);
  useEffect(() => {
    void load().then(apply);
    return () => request.current?.abort();
  }, [load, apply]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.key === '[' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !target?.closest('input,textarea,select,[contenteditable="true"]')
      ) {
        event.preventDefault();
        toggleNav();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [toggleNav]);
  useEffect(() => {
    if (plan && location.hash) {
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.focus();
    }
  }, [plan]);
  const refresh = (q = filter.q, status = filter.status) => {
    setState('cargando');
    setData(null);
    setPlan(null);
    setProjects([]);
    setFilter({ q, status });
    void load(q, status).then(apply);
  };
  const logout = async () => {
    loggingOut.current = true;
    request.current?.abort();
    closeDrawer();
    setData(null);
    setPlan(null);
    setProjects([]);
    setState('pendiente');
    try {
      const me = await fetch('/api/v1/me', { cache: 'no-store' });
      if (me.status !== 200) {
        setState(responseState(me.status));
        return;
      }
      const session = (await me.json()) as { csrfToken: string };
      const result = await fetch('/api/v1/auth/logout', {
        method: 'POST',
        headers: { 'X-Asserta-CSRF': session.csrfToken },
        cache: 'no-store',
      });
      setState(result.status === 204 ? 'sesion' : responseState(result.status));
    } catch {
      setState('error');
    } finally {
      loggingOut.current = false;
    }
  };
  const nav = (
    <div className="index">
      <Link href="/" className="wordmark" onClick={closeDrawer}>
        <b>Asserta</b>
        <span>Projects</span>
      </Link>
      <nav aria-label="Navegación principal" className="toc">
        {links.map(([label, href], i) => (
          <div key={label}>
            {href ? (
              <Link
                href={href}
                className="toc-item"
                onClick={closeDrawer}
                aria-current={
                  (view === 'home' && href === '/') || (view !== 'home' && href === '/projects')
                    ? 'page'
                    : undefined
                }
              >
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <span>{label}</span>
                <span className="lead" />
                {i === 1 && data ? <span className="c">{data.projects.length}</span> : null}
              </Link>
            ) : (
              <span className="toc-item" aria-disabled="true" title="Próximamente">
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <span>{label}</span>
                <span className="lead" />
                <span className="sr-only">Próximamente</span>
              </span>
            )}
            {i === 1 && data?.projects.length ? (
              <div className="toc-sub">
                {data.projects.slice(0, 3).map((p) => (
                  <Link key={p.id} href={planLink(p.id)} onClick={closeDrawer}>
                    {p.visibility === 'restricted' ? <Icon name="lock" /> : null}
                    <span className="code">{p.code}</span>
                    <span className="name">{p.name}</span>
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </nav>
      <div className="nav-foot">
        {data ? (
          <div className="identity">
            <span className="av" aria-hidden="true">
              {data.user.displayName
                .split(' ')
                .map((s) => s[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div className="who">
              {data.user.displayName}
              <small>Sesión corporativa</small>
            </div>
          </div>
        ) : null}
        <div className="foot-actions">
          <button className="btn" onClick={prefs.toggle}>
            <Icon name={prefs.theme === 'light' ? 'moon' : 'sun'} />
            {prefs.theme === 'light' ? 'Modo oscuro' : 'Modo claro'}
          </button>
          {data ? (
            <button className="icon-btn" aria-label="Cerrar sesión" onClick={() => void logout()}>
              <Icon name="log-out" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
  return (
    <>
      <a className="skip" href="#contenido">
        Saltar al contenido
      </a>
      <div className="app" data-collapsed={prefs.collapsed}>
        <aside className="desktop-index" aria-label="Índice">
          {nav}
        </aside>
        <dialog
          ref={drawer}
          className="drawer"
          aria-label="Índice de navegación"
          onKeyDown={(event) => {
            if (event.key !== 'Tab') return;
            const nodes = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'a[href],button:not(:disabled),[tabindex="0"]',
              ),
            ).filter((node) => node.getClientRects().length > 0);
            const first = nodes[0],
              last = nodes[nodes.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
          onClose={() => {
            setDrawerOpen(false);
            trigger.current?.focus();
          }}
          onClick={(e) => {
            if (e.target === drawer.current) closeDrawer();
          }}
        >
          <div className="drawer-close">
            <button className="icon-btn" aria-label="Cerrar navegación" onClick={closeDrawer}>
              <Icon name="x" />
            </button>
          </div>
          {nav}
        </dialog>
        <main id="contenido" className="main" tabIndex={-1}>
          <div className="kicker">
            <button
              ref={trigger}
              className="icon-btn"
              aria-label="Alternar navegación"
              aria-keyshortcuts="["
              aria-expanded={mobile ? drawerOpen : !prefs.collapsed}
              onClick={toggleNav}
            >
              <Icon name="panel-left" />
            </button>
            <span className="date-line">
              {data ? (
                <time dateTime={data.today}>{data.today} · Tu espacio de trabajo</time>
              ) : (
                'Asserta Projects'
              )}
            </span>
            <span className="spacer" />
            {data ? (
              <button className="btn secondary-action" onClick={() => refresh()}>
                <Icon name="refresh" />
                Actualizar
              </button>
            ) : null}
          </div>
          <h1 className="page-title">
            {view === 'home'
              ? 'Mi trabajo'
              : view === 'projects'
                ? 'Mis proyectos'
                : (plan?.project.name ?? 'Resumen del plan')}
          </h1>
          {state ? (
            <StateBlock
              state={state}
              onRetry={() => refresh()}
              onHome={() => {
                router.push('/');
              }}
            />
          ) : data ? (
            view === 'home' ? (
              <Dashboard
                data={data}
                q={filter.q}
                status={filter.status}
                onRefresh={() => refresh()}
                onSearch={(q, status) => refresh(q, status)}
              />
            ) : view === 'projects' ? (
              <ProjectTable projects={projects} />
            ) : plan ? (
              <>
                <div className="project-context">
                  <span className="mono">{plan.project.code}</span>
                  <span>Resumen del plan</span>
                </div>
                <p className="plan-notice">
                  Vista de lectura de tareas. La edición y la línea de tiempo estarán disponibles
                  próximamente.
                </p>
                <div className="table-wrap">
                  <table className="projects-table">
                    <caption className="sr-only">Tareas del proyecto</caption>
                    <thead>
                      <tr>
                        <th scope="col">Tarea</th>
                        <th scope="col">Estado</th>
                        <th scope="col">Prioridad</th>
                        <th scope="col">Progreso</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.tasks.map((t) => (
                        <tr key={t.id} id={'task-' + t.id} tabIndex={-1}>
                          <th scope="row">{t.name}</th>
                          <td>{t.status.replaceAll('_', ' ')}</td>
                          <td>{t.priority}</td>
                          <td>{t.progress === null ? '—' : `${t.progress}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!plan.tasks.length ? (
                  <p className="empty-section">Este proyecto todavía no tiene tareas.</p>
                ) : null}
              </>
            ) : null
          ) : null}
        </main>
      </div>
    </>
  );
}
