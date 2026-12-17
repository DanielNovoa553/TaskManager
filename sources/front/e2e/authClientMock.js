const signedOutKey = 'task-manager-e2e-signed-out';
const mockUser = {
  sub: 'e2e-user-sub',
  name: 'Usuario de prueba',
  email: 'usuario@example.test',
};
const listeners = new Set();

/**
 * Lee la sesión ficticia aislada al servidor E2E.
 * @returns {Promise<object | null>} Perfil simulado o null cuando está cerrado.
 * @throws {Error} Si la sesión de prueba no puede consultarse.
 */
export async function getCurrentUser() {
  return sessionStorage.getItem(signedOutKey) === 'true' ? null : mockUser;
}

/**
 * Provee un token opaco solo para las peticiones interceptadas por Playwright.
 * @returns {Promise<string>} Token de prueba sin valor de autorización real.
 * @throws {Error} Si la sesión simulada está cerrada.
 */
export async function getIdToken() {
  if (sessionStorage.getItem(signedOutKey) === 'true') {
    throw new Error('La sesión simulada está cerrada.');
  }
  return 'e2e-test-id-token';
}

/**
 * Simula el regreso exitoso desde Google en las pruebas de navegador.
 * @returns {Promise<void>} Notifica la nueva sesión simulada.
 * @throws {Error} Si sessionStorage no está disponible en el navegador de prueba.
 */
export async function signInWithGoogle() {
  sessionStorage.removeItem(signedOutKey);
  listeners.forEach((listener) => listener('signedIn'));
}

/**
 * Cierra la sesión simulada y notifica el cambio al Provider.
 * @returns {Promise<void>} No devuelve valor.
 * @throws {Error} Si sessionStorage no está disponible en el navegador de prueba.
 */
export async function signOutCurrentUser() {
  sessionStorage.setItem(signedOutKey, 'true');
  listeners.forEach((listener) => listener('signedOut'));
}

/**
 * Registra un listener de eventos para la sesión simulada.
 * @param {(event: string) => void} listener Callback para los cambios de sesión.
 * @returns {() => void} Función que elimina el listener.
 * @throws {TypeError} Si listener no es una función.
 */
export function listenToAuth(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const cognitoAuthClient = {
  getCurrentUser,
  getIdToken,
  signInWithGoogle,
  signOut: signOutCurrentUser,
  listenToAuth,
};
