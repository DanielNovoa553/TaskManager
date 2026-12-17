import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { useAuth } from './AuthProvider.jsx';

/**
 * Muestra el perfil activo y permite cerrar la sesión.
 * @param {{user?: object, onSignOut?: () => Promise<void>}} props Perfil y acción opcionales.
 * @returns {JSX.Element} Encabezado semántico de la sesión.
 * @throws {Error} Si no hay usuario ni contexto de autenticación.
 */
export default function UserHeader({ user: suppliedUser, onSignOut: suppliedSignOut } = {}) {
  const auth = useAuth();
  const user = suppliedUser || auth.user;
  const signOut = suppliedSignOut || auth.signOut;
  const [pending, setPending] = useState(false);

  /**
   * Cierra sesión y mantiene visible el progreso hasta que responde Cognito.
   * @returns {Promise<void>} No devuelve valor al completar el cierre.
   * @throws {Error} Si Cognito no consigue cerrar la sesión.
   */
  async function handleSignOut() {
    setPending(true);
    try {
      await signOut();
    } finally {
      setPending(false);
    }
  }

  if (!user) throw new Error('UserHeader requiere el perfil de la sesión activa.');

  return (
    <header className="user-header">
      <a className="wordmark" href="/" aria-label="Task Manager, inicio">
        <span className="brand-mark brand-mark-small" aria-hidden="true">T</span>
        <span>Task Manager</span>
      </a>
      <div className="user-header-profile">
        <div className="user-identity">
          <span className="user-name">{user.name}</span>
          <span className="user-email">{user.email}</span>
        </div>
        <button
          className="icon-button sign-out-button"
          type="button"
          aria-label="Cerrar sesión"
          aria-busy={pending}
          disabled={pending}
          onClick={handleSignOut}
        >
          <FontAwesomeIcon icon={faArrowRightFromBracket} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
