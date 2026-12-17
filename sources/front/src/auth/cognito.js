import { Amplify } from 'aws-amplify';
import { fetchAuthSession, fetchUserAttributes, getCurrentUser, signInWithRedirect, signOut } from 'aws-amplify/auth';
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito';
import { Hub, sessionStorage } from 'aws-amplify/utils';
import { getPublicConfig } from '../config.js';

let configured = false;

/**
 * Configura Amplify una sola vez con el cliente público de Cognito.
 * @returns {void} No devuelve valor.
 * @throws {Error} Si la configuración pública es inválida.
 */
function configureCognito() {
  if (configured) return;

  const config = getPublicConfig();
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: config.userPoolId,
        userPoolClientId: config.userPoolClientId,
        loginWith: {
          oauth: {
            domain: config.cognitoDomain,
            scopes: config.oauthScopes,
            redirectSignIn: [config.redirectSignIn],
            redirectSignOut: [config.redirectSignOut],
            responseType: 'code',
          },
        },
      },
    },
  });
  cognitoUserPoolsTokenProvider.setKeyValueStorage(sessionStorage);
  configured = true;
}

/**
 * Recupera la identidad y atributos visibles de la sesión Cognito.
 * @returns {Promise<{sub: string, name: string, email: string} | null>} Usuario o null si no hay sesión.
 * @throws {Error} Si falla Cognito o faltan atributos requeridos del perfil.
 */
export async function getSessionUser() {
  configureCognito();
  try {
    const [currentUser, attributes] = await Promise.all([getCurrentUser(), fetchUserAttributes()]);
    const sub = currentUser.userId || attributes.sub;
    if (!sub || !attributes.name || !attributes.email) {
      throw new Error('El perfil de Cognito debe incluir sub, name y email.');
    }
    return { sub, name: attributes.name, email: attributes.email };
  } catch (error) {
    if (error?.name === 'UserUnAuthenticatedException') return null;
    throw error;
  }
}

/**
 * Obtiene el ID token vigente para una única petición protegida.
 * @returns {Promise<string>} ID token de la sesión actual.
 * @throws {Error} Si no existe un token válido o falla la renovación.
 */
export async function getIdToken() {
  configureCognito();
  const session = await fetchAuthSession();
  const token = session.tokens?.idToken?.toString();
  if (!token) {
    const error = new Error('La sesión de Cognito no contiene un ID token.');
    error.name = 'UserUnAuthenticatedException';
    throw error;
  }
  return token;
}

/**
 * Inicia el flujo de Managed Login con Google.
 * @returns {Promise<void>} La navegación continúa mediante redirección OAuth.
 * @throws {Error} Si Amplify no puede iniciar la redirección.
 */
export async function signInWithGoogle() {
  configureCognito();
  await signInWithRedirect({ provider: 'Google' });
}

/**
 * Cierra la sesión actual y limpia los tokens locales de Cognito.
 * @returns {Promise<void>} No devuelve valor.
 * @throws {Error} Si Cognito no puede completar el cierre de sesión.
 */
export async function signOutCurrentUser() {
  configureCognito();
  await signOut();
}

/**
 * Suscribe un listener a eventos de autenticación de Amplify.
 * @param {(event: string) => void} listener Función que recibe el nombre del evento.
 * @returns {() => void} Función que elimina la suscripción.
 * @throws {TypeError} Si el listener no es una función.
 */
export function listenToAuth(listener) {
  configureCognito();
  return Hub.listen('auth', ({ payload }) => listener(payload.event));
}

export const cognitoAuthClient = {
  getCurrentUser: getSessionUser,
  getIdToken,
  signInWithGoogle,
  signOut: signOutCurrentUser,
  listenToAuth,
};
