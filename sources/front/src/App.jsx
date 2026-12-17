import { useAuth } from './auth/AuthProvider.jsx';
import SignInPage from './auth/SignInPage.jsx';
import TaskPage from './features/tasks/TaskPage.jsx';

/**
 * Selecciona la vista correspondiente al estado de autenticación.
 * @param {{taskAdapter?: object}} props Adapter opcional para pruebas de integración.
 * @returns {JSX.Element} Pantalla de sesión, error o tareas.
 * @throws {Error} Si se renderiza fuera del AuthProvider.
 */
export default function App({ taskAdapter }) {
  const { status, error, retry, user } = useAuth();

  if (status === 'initializing') {
    return (
      <main className="app-shell" aria-busy="true">
        <p className="sr-only" role="status">Comprobando la sesión…</p>
        <div className="auth-loading" aria-hidden="true" />
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className="app-shell">
        <section className="state-card" role="alert">
          <h1>No pudimos comprobar tu sesión</h1>
          <p>{error.message}</p>
          <button className="button button-primary" type="button" onClick={retry}>
            Reintentar
          </button>
        </section>
      </main>
    );
  }

  if (status === 'signedOut') return <SignInPage />;
  return <TaskPage adapter={taskAdapter} user={user} />;
}
