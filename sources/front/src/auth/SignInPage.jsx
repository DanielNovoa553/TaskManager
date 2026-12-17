import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRightToBracket } from '@fortawesome/free-solid-svg-icons';
import { useAuth } from './AuthProvider.jsx';

/**
 * Presenta el acceso obligatorio mediante Google y errores recuperables.
 * @returns {JSX.Element} Pantalla de inicio de sesión.
 * @throws {Error} Si se renderiza fuera del AuthProvider.
 */
export default function SignInPage() {
  const { signIn } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  /**
   * Inicia Managed Login sin mostrar detalles internos de Cognito.
   * @returns {Promise<void>} Navega a Cognito o presenta un error.
   * @throws {Error} Si no se puede iniciar la redirección.
   */
  async function handleSignIn() {
    setPending(true);
    setError(null);
    try {
      await signIn();
    } catch (signInError) {
      setError(signInError instanceof Error
        ? 'No pudimos iniciar sesión con Google. Inténtalo de nuevo.'
        : 'No pudimos iniciar sesión con Google.');
      setPending(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="sign-in-heading">
        <div className="brand-mark" aria-hidden="true">T</div>
        <p className="eyebrow">Organiza tu día</p>
        <h1 id="sign-in-heading">Tus tareas, en un solo lugar</h1>
        <p className="auth-description">Inicia sesión con Google para consultar y administrar tus tareas personales.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button
          className="button button-primary sign-in-button"
          type="button"
          disabled={pending}
          aria-busy={pending}
          onClick={handleSignIn}
        >
          <FontAwesomeIcon icon={faArrowRightToBracket} aria-hidden="true" />
          {pending ? 'Conectando…' : 'Continuar con Google'}
        </button>
        <p className="privacy-note">Tus tareas solo son visibles para tu cuenta.</p>
      </section>
    </main>
  );
}
