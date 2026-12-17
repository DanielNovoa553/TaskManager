import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { cognitoAuthClient } from './cognito.js';

// PATTERN: Provider
const AuthContext = createContext(null);

/**
 * Identifica errores de Amplify que representan ausencia de sesión.
 * @param {unknown} error Error producido por el cliente de autenticación.
 * @returns {boolean} Indica si debe mostrarse el inicio de sesión.
 * @throws {void} No lanza errores.
 */
function isSignedOutError(error) {
  return ['UserUnAuthenticatedException', 'NotAuthorizedException'].includes(error?.name);
}

/**
 * Provee el estado de sesión y las acciones de Cognito al árbol React.
 * @param {{children: import('react').ReactNode, authClient?: object}} props Hijos y cliente Cognito reemplazable en pruebas.
 * @returns {JSX.Element} Árbol de la aplicación con el contexto de sesión.
 * @throws {Error} Si el cliente de autenticación no implementa la interfaz esperada.
 */
export function AuthProvider({ children, authClient = cognitoAuthClient }) {
  const [status, setStatus] = useState('initializing');
  const [user, setUser] = useState(null);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    setStatus('initializing');
    setUser(null);
    setError(null);
    try {
      const currentUser = await authClient.getCurrentUser();
      setUser(currentUser);
      setStatus(currentUser ? 'authenticated' : 'signedOut');
    } catch (loadError) {
      if (isSignedOutError(loadError)) {
        setUser(null);
        setStatus('signedOut');
        return;
      }
      setError(loadError instanceof Error ? loadError : new Error('No se pudo comprobar la sesión.'));
      setStatus('error');
    }
  }, [authClient]);

  useEffect(() => {
    let active = true;
    const refreshIfActive = async () => {
      if (active) await refresh();
    };
    let unsubscribe = () => {};
    try {
      unsubscribe = authClient.listenToAuth((event) => {
        if (event === 'signInWithRedirect_failure' || event === 'tokenRefresh_failure') {
          setError(new Error('No se pudo completar la autenticación. Intenta iniciar sesión de nuevo.'));
          setStatus('error');
          setUser(null);
          return;
        }
        if (['signedIn', 'signedOut', 'signInWithRedirect', 'signOut', 'tokenRefresh'].includes(event)) {
          void refreshIfActive();
        }
      });
    } catch (listenerError) {
      setError(listenerError instanceof Error ? listenerError : new Error('No se pudo inicializar Cognito.'));
      setStatus('error');
      return () => {
        active = false;
      };
    }
    void refreshIfActive();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [authClient, refresh]);

  const signIn = useCallback(() => authClient.signInWithGoogle(), [authClient]);

  const signOutUser = useCallback(async () => {
    setStatus('initializing');
    setUser(null);
    setError(null);
    try {
      await authClient.signOut();
      setStatus('signedOut');
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError : new Error('No se pudo cerrar la sesión.'));
      setStatus('error');
    }
  }, [authClient]);

  const handleUnauthorized = useCallback(async () => {
    setStatus('initializing');
    setUser(null);
    setError(null);
    try {
      await authClient.signOut();
      setStatus('signedOut');
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError : new Error('La sesión expiró y no pudo cerrarse.'));
      setStatus('error');
    }
  }, [authClient]);

  const value = useMemo(() => ({
    status,
    user,
    error,
    getIdToken: authClient.getIdToken,
    signIn,
    signOut: signOutUser,
    handleUnauthorized,
    retry: refresh,
  }), [authClient.getIdToken, error, handleUnauthorized, refresh, signIn, signOutUser, status, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Accede al estado de sesión del Provider más cercano.
 * @returns {{status: string, user: object | null, error: Error | null, getIdToken: Function, signIn: Function, signOut: Function, handleUnauthorized: Function, retry: Function}} Estado y acciones de autenticación.
 * @throws {Error} Si se usa fuera de AuthProvider.
 */
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider.');
  return context;
}
