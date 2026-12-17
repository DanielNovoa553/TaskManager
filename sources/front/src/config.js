/**
 * Error de configuración pública que identifica la variable inválida.
 */
export class ConfigurationError extends Error {
  /**
   * Crea un error de configuración legible para el entorno de ejecución.
   * @param {string} variable Nombre público de la variable.
   * @param {string} reason Motivo por el que no puede usarse.
   * @returns {void} No devuelve valor.
   * @throws {TypeError} Si los argumentos no son cadenas.
   */
  constructor(variable, reason) {
    super(`${variable}: ${reason}`);
    this.name = 'ConfigurationError';
    this.variable = variable;
  }
}

/**
 * Devuelve una variable pública no vacía.
 * @param {Record<string, string | undefined>} env Variables del build.
 * @param {string} name Nombre de la variable.
 * @returns {string} Valor sin espacios externos.
 * @throws {ConfigurationError} Si la variable falta o está vacía.
 */
function requiredValue(env, name) {
  const value = env[name]?.trim();
  if (!value) throw new ConfigurationError(name, 'es obligatoria.');
  return value;
}

/**
 * Valida y normaliza una URL de callback de Cognito.
 * @param {string} value URL pública de callback.
 * @param {string} name Nombre de la variable asociada.
 * @returns {string} URL absoluta normalizada.
 * @throws {ConfigurationError} Si no es HTTPS ni loopback HTTP.
 */
function validateRedirect(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigurationError(name, 'debe ser una URL absoluta.');
  }

  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  const isLocalHttp = url.protocol === 'http:' && localHosts.has(url.hostname);
  if (url.protocol !== 'https:' && !isLocalHttp) {
    throw new ConfigurationError(name, 'debe usar HTTPS, excepto en loopback local.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ConfigurationError(name, 'no debe incluir credenciales, query ni fragmento.');
  }
  return url.toString();
}

/**
 * Valida la configuración pública de Vite usada por la SPA.
 * @param {Record<string, string | undefined>} env Variables públicas de build.
 * @returns {{apiBaseUrl: string, userPoolId: string, userPoolClientId: string, cognitoDomain: string, redirectSignIn: string, redirectSignOut: string, oauthScopes: string[]}} Configuración validada.
 * @throws {ConfigurationError} Si falta un valor o incumple el formato requerido.
 */
export function getPublicConfig(env = import.meta.env) {
  const apiBaseUrl = getApiBaseUrl(env);
  const domainValue = requiredValue(env, 'VITE_COGNITO_DOMAIN').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!/^[a-z0-9.-]+$/i.test(domainValue) || domainValue.includes('..')) {
    throw new ConfigurationError('VITE_COGNITO_DOMAIN', 'debe ser un dominio sin protocolo ni ruta.');
  }

  const oauthScopes = requiredValue(env, 'VITE_COGNITO_OAUTH_SCOPES')
    .split(',')
    .map((scope) => scope.trim())
    .filter(Boolean);
  if (!['openid', 'email', 'profile', 'aws.cognito.signin.user.admin'].every((scope) => oauthScopes.includes(scope))) {
    throw new ConfigurationError('VITE_COGNITO_OAUTH_SCOPES', 'debe incluir openid, email, profile y aws.cognito.signin.user.admin.');
  }

  return {
    apiBaseUrl,
    userPoolId: requiredValue(env, 'VITE_COGNITO_USER_POOL_ID'),
    userPoolClientId: requiredValue(env, 'VITE_COGNITO_USER_POOL_CLIENT_ID'),
    cognitoDomain: domainValue,
    redirectSignIn: validateRedirect(
      requiredValue(env, 'VITE_COGNITO_REDIRECT_SIGN_IN'),
      'VITE_COGNITO_REDIRECT_SIGN_IN',
    ),
    redirectSignOut: validateRedirect(
      requiredValue(env, 'VITE_COGNITO_REDIRECT_SIGN_OUT'),
      'VITE_COGNITO_REDIRECT_SIGN_OUT',
    ),
    oauthScopes,
  };
}

/**
 * Devuelve la URL base validada para las peticiones del Adapter.
 * @param {Record<string, string | undefined>} env Variables públicas de build.
 * @returns {string} Origen y prefijo de ruta normalizados.
 * @throws {ConfigurationError} Si la URL falta o incumple el formato HTTP(S).
 */
export function getApiBaseUrl(env = import.meta.env) {
  const apiBase = requiredValue(env, 'VITE_API_BASE_URL');
  let apiUrl;
  try {
    apiUrl = new URL(apiBase);
  } catch {
    throw new ConfigurationError('VITE_API_BASE_URL', 'debe ser una URL absoluta.');
  }
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  const isLocalHttp = apiUrl.protocol === 'http:' && localHosts.has(apiUrl.hostname);
  if (
    (apiUrl.protocol !== 'https:' && !isLocalHttp)
    || apiUrl.username
    || apiUrl.password
    || apiUrl.search
    || apiUrl.hash
  ) {
    throw new ConfigurationError('VITE_API_BASE_URL', 'debe usar HTTPS, excepto en loopback local, y no incluir credenciales, query ni fragmento.');
  }
  return `${apiUrl.origin}${apiUrl.pathname.replace(/\/+$/, '')}`;
}
