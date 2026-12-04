import Link from 'next/link';
import type { HomeDashboard, HomeProject } from '@asserta/contracts';
import { Icon, StateBlock } from './state';
export const planLink = (projectId: string, taskId?: string) =>
  `/projects/${encodeURIComponent(projectId)}/gantt${taskId ? '#task-' + encodeURIComponent(taskId) : ''}`;
export function ProjectTable({ projects }: { projects: HomeProject[] }) {
  return projects.length ? (
    <div className="table-wrap">
      <table className="projects-table">
        <caption className="sr-only">Proyectos accesibles</caption>
        <thead>
          <tr>
            <th scope="col">Código</th>
            <th scope="col">Proyecto</th>
            <th scope="col">Inicio</th>
            <th scope="col">Estado</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id}>
              <td className="code">{p.code}</td>
              <td>
                <Link href={planLink(p.id)}>
                  {p.visibility === 'restricted' ? (
                    <>
                      <Icon name="lock" />
                      <span className="sr-only">Restringido: </span>
                    </>
                  ) : null}
                  {p.name}
                </Link>
              </td>
              <td>
                <time dateTime={p.startDate}>{p.startDate}</time>
              </td>
              <td>{p.status.replaceAll('_', ' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="empty-section">No hay proyectos disponibles para tu usuario.</p>
  );
}
export function Dashboard({
  data,
  onRefresh,
  q,
  status,
  onSearch,
}: {
  data: HomeDashboard;
  onRefresh: () => void;
  q: string;
  status: string;
  onSearch: (q: string, status: string) => void;
}) {
  const days = new Map<string, HomeDashboard['tasks']>();
  for (const t of data.tasks) {
    const group = days.get(t.finish) ?? [];
    group.push(t);
    days.set(t.finish, group);
  }
  return (
    <>
      <dl className="figs">
        {[
          ['Tareas abiertas', data.counts.open, ''],
          ['Vencidas', data.counts.overdue, 'danger'],
          ['Conflictos', data.counts.conflicts, 'warn'],
          ['Hitos · próximos 14 días', data.counts.milestones, ''],
        ].map(([label, count, color]) => (
          <div className={'fig ' + color} key={label}>
            <dt>{label}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
      {data.invalidPlanProjects > 0 ? (
        <p className="banner warn" role="status">
          No se ha podido calcular el plan de {data.invalidPlanProjects} proyecto(s). Sus fechas y
          tareas no se incluyen en estos indicadores.
        </p>
      ) : null}
      {data.access.platformAdmin && !data.projects.length ? (
        <section className="section">
          <div className="sec-h">
            <span className="n">01</span>
            <h2>Tu espacio de plataforma</h2>
          </div>
          <p className="empty-section">
            Tu cuenta administra la plataforma. Los proyectos aparecen cuando tienes acceso
            explícito a su contenido.
          </p>
        </section>
      ) : null}
      <div className="cols12">
        <section className="section">
          <div className="sec-h">
            <span className="n">01</span>
            <h2>Mi agenda</h2>
            <span className="mono dim">{data.totalMatching}</span>
          </div>
          <form
            className="filterbar"
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              onSearch(String(values.get('q') ?? ''), String(values.get('status') ?? 'open'));
            }}
          >
            <label className="search">
              Buscar en mis tareas
              <span className="field">
                <Icon name="search" />
                <input
                  type="search"
                  name="q"
                  maxLength={120}
                  defaultValue={q}
                  placeholder="Tarea, proyecto o código"
                />
              </span>
            </label>
            <label>
              Estado
              <span className="field">
                <select name="status" defaultValue={status}>
                  <option value="open">Abiertas</option>
                  <option value="all">Todas</option>
                  <option value="completada">Completadas</option>
                </select>
              </span>
            </label>
            <button className="btn" type="submit">
              Buscar
            </button>
          </form>
          <p className="filter-note">
            Tareas en las que eres responsable o colaborador. Los indicadores muestran el total sin
            filtros.
          </p>
          {!data.tasks.length ? (
            <StateBlock
              state="vacio"
              title={q || status !== 'open' ? 'No hay tareas que coincidan' : undefined}
              body={
                q || status !== 'open' ? 'Prueba con otros términos o cambia el estado.' : undefined
              }
              onRetry={onRefresh}
            />
          ) : (
            Array.from(days, ([date, tasks]) => (
              <div className="day" key={date}>
                <div className={'day-label ' + (tasks.some((t) => t.overdue) ? 'warn' : '')}>
                  <b>{date.slice(8)}</b>
                  <span>
                    {date.slice(5, 7)} / {date.slice(0, 4)}
                  </span>
                </div>
                <ul>
                  {tasks.map((t) => (
                    <li key={t.id}>
                      <Link href={planLink(t.projectId, t.id)}>
                        <span className="task-name">{t.name}</span>
                        <span className="task-meta">
                          {t.projectCode} · {t.relation} · {t.status.replaceAll('_', ' ')}
                          {t.overdue ? ' · Vencida' : ''}
                        </span>
                        <span className="task-progress">
                          {t.kind === 'milestone' ? (
                            <Icon name="diamond" />
                          ) : t.progress === null ? (
                            '—'
                          ) : (
                            `${t.progress}%`
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
          {data.hasMore ? (
            <p className="banner">
              Se muestran las primeras 100 de {data.totalMatching} tareas. Acota la búsqueda para
              consultar las restantes.
            </p>
          ) : null}
        </section>
        <div className="right-column">
          <section className="section">
            <div className="sec-h">
              <span className="n">02</span>
              <h2>Próximos hitos</h2>
            </div>
            <p className="filter-note">
              En tus proyectos accesibles · próximos 14 días · máximo 20
            </p>
            {data.milestones.length ? (
              data.milestones.map((t) => (
                <div className="mstone" key={t.id}>
                  <time dateTime={t.finish}>
                    {t.finish.slice(8)}/{t.finish.slice(5, 7)}
                  </time>
                  <span className="code">{t.projectCode}</span>
                  <Link href={planLink(t.projectId, t.id)}>
                    <Icon name="diamond" /> {t.name}
                  </Link>
                </div>
              ))
            ) : (
              <p className="empty-section">No hay hitos previstos en este periodo.</p>
            )}
          </section>
          <section className="section">
            <div className="sec-h">
              <span className="n">03</span>
              <h2>Avisos de planificación</h2>
            </div>
            <p className="filter-note">Conflictos vigentes en tus tareas · máximo 30</p>
            {data.conflicts.length ? (
              data.conflicts.map((c) => (
                <div className="note" key={c.projectId + c.dependencyId + c.kind}>
                  <Icon name="alert" />
                  <div>
                    <p>
                      <Link href={planLink(c.projectId, c.taskId)}>{c.taskName}</Link>: conflicto{' '}
                      {c.kind}, desfase de {c.deficitDays} día(s).
                    </p>
                    <small>
                      {c.projectCode} · {c.acknowledged ? 'Reconocido' : 'Pendiente de reconocer'}
                    </small>
                  </div>
                </div>
              ))
            ) : (
              <p className="empty-section">No hay conflictos registrados en tus tareas.</p>
            )}
          </section>
        </div>
      </div>
      <section className="section projects-section">
        <div className="sec-h">
          <span className="n">04</span>
          <h2>Proyectos recientes</h2>
          <Link href="/projects">
            Ver proyectos <Icon name="arrow" />
          </Link>
        </div>
        <p className="filter-note">Creados recientemente · máximo 50</p>
        <ProjectTable projects={data.projects} />
      </section>
    </>
  );
}
