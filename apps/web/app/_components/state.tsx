export type ViewState =
  'cargando' | 'vacio' | 'error' | 'sinpermiso' | 'sesion' | 'conflicto' | 'pendiente';
export function Icon({ name }: { name: string }) {
  return <span className={'i i-' + name} aria-hidden="true" />;
}
const copy = {
  cargando: {
    title: 'Cargando tu espacio de trabajo…',
    body: 'Estamos consultando tus proyectos y tareas.',
    icon: 'loader',
  },
  vacio: {
    title: 'Todo preparado para tu próximo proyecto',
    body: 'Todavía no tienes tareas en los proyectos a los que puedes acceder.',
    icon: 'diamond',
  },
  error: {
    title: 'No se ha podido cargar esta vista',
    body: 'Vuelve a intentarlo. No se ha modificado ningún dato.',
    icon: 'refresh',
  },
  sinpermiso: {
    title: 'Esta vista no está disponible',
    body: 'No se ha encontrado el contenido o no tienes permiso para consultarlo.',
    icon: 'lock',
  },
  sesion: {
    title: 'Vuelve a iniciar sesión',
    body: 'Tu sesión ha caducado o ha sido invalidada. Identifícate con tu cuenta corporativa para continuar.',
    icon: 'key',
  },
  conflicto: {
    title: 'La información ha cambiado',
    body: 'Recarga la versión actual antes de continuar. Ningún cambio se ha sobrescrito.',
    icon: 'alert',
  },
  pendiente: {
    title: 'Operación en curso',
    body: 'Espera a que termine antes de continuar.',
    icon: 'clock',
  },
};
export function StateBlock({
  state,
  onRetry,
  onHome,
  title,
  body,
}: {
  state: ViewState;
  onRetry?: () => void;
  onHome?: () => void;
  title?: string | undefined;
  body?: string | undefined;
}) {
  const message = copy[state];
  return (
    <section
      className="state"
      data-state={state}
      role={state === 'error' || state === 'conflicto' ? 'alert' : 'status'}
      aria-live="polite"
      aria-busy={state === 'cargando' || state === 'pendiente'}
    >
      <Icon name={message.icon} />
      <h2>{title ?? message.title}</h2>
      <p>{body ?? message.body}</p>
      <div className="actions">
        {state === 'sesion' ? (
          <a className="btn btn-primary" href="/api/v1/auth/login">
            Iniciar sesión con Entra ID
          </a>
        ) : null}
        {onRetry && ['error', 'conflicto', 'vacio'].includes(state) ? (
          <button className="btn btn-primary" onClick={onRetry}>
            {state === 'conflicto'
              ? 'Recargar información'
              : state === 'vacio'
                ? 'Actualizar'
                : 'Reintentar'}
          </button>
        ) : null}
        {onHome && state === 'sinpermiso' ? (
          <button className="btn" onClick={onHome}>
            Volver al inicio
          </button>
        ) : null}
      </div>
    </section>
  );
}
