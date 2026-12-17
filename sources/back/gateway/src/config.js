'use strict';

/**
 * Lee y valida la configuración necesaria para iniciar el gateway.
 * @param {NodeJS.ProcessEnv} env Variables de entorno.
 * @returns {object} Configuración validada.
 * @throws {Error} Si falta una variable o su valor no es válido.
 */
function loadConfig(env) {
  const required = (name) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`Falta la variable ${name}.`);
    return value;
  };
  const port = required('PORT');
  const timeout = required('TASK_SERVICE_TIMEOUT_MS');
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('PORT debe ser un puerto válido.');
  }
  if (!/^\d+$/.test(timeout) || !Number.isSafeInteger(Number(timeout)) || Number(timeout) < 1 || Number(timeout) > 2147483647) {
    throw new Error('TASK_SERVICE_TIMEOUT_MS debe ser un entero positivo válido.');
  }
  const serviceUrl = new URL(required('TASK_SERVICE_URL'));
  if (!['http:', 'https:'].includes(serviceUrl.protocol) || serviceUrl.username || serviceUrl.password || serviceUrl.search || serviceUrl.hash) {
    throw new Error('TASK_SERVICE_URL debe ser una URL HTTP(S) sin credenciales, query ni fragmento.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(serviceUrl.hostname);
  if (!local && serviceUrl.protocol !== 'https:') {
    throw new Error('TASK_SERVICE_URL remota debe usar HTTPS.');
  }
  const origin = required('ALLOWED_ORIGIN');
  const parsedOrigin = new URL(origin);
  if (!['http:', 'https:'].includes(parsedOrigin.protocol) || parsedOrigin.origin !== origin) {
    throw new Error('ALLOWED_ORIGIN debe ser un origen HTTP(S) exacto.');
  }
  return {
    port: Number(port),
    timeoutMs: Number(timeout),
    serviceUrl,
    userPoolId: required('COGNITO_USER_POOL_ID'),
    clientId: required('COGNITO_CLIENT_ID'),
    allowedOrigin: origin,
    region: local ? env.AWS_REGION?.trim() : required('AWS_REGION'),
  };
}

module.exports = { loadConfig };
