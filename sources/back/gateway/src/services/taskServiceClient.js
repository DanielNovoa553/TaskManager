'use strict';

const http = require('node:http');
const https = require('node:https');
const { isLocalhostUrl, signRequest } = require('../signing/sigv4');

// PATTERN: Facade

/**
 * Crea el cliente del servicio y encapsula el transporte y la firma.
 * @param {object} config URL, región y timeout del servicio.
 * @param {Function} signer Función de firma inyectable para pruebas.
 * @returns {Function} Función que reenvía una petición HTTP.
 * @throws {Error} Si falla la configuración del cliente.
 */
function createTaskServiceClient(config, signer = signRequest) {
  return async (req) => {
    const body = await readBody(req);
    const target = new URL(config.serviceUrl);
    const queryIndex = req.originalUrl.indexOf('?');
    const path = queryIndex < 0 ? req.originalUrl : req.originalUrl.slice(0, queryIndex);
    const search = queryIndex < 0 ? '' : req.originalUrl.slice(queryIndex);
    target.pathname = `${target.pathname.replace(/\/$/, '')}${path}`;
    target.search = search;
    const query = {};
    for (const [key, value] of target.searchParams) {
      if (Object.hasOwn(query, key)) query[key] = [].concat(query[key], value);
      else Object.defineProperty(query, key, { value, writable: true, enumerable: true, configurable: true });
    }
    const headers = { host: target.host, 'x-user-id': req.userId, 'x-request-id': req.requestId };
    if (req.get('Content-Type')) headers['content-type'] = req.get('Content-Type');
    if (req.get('Accept')) headers.accept = req.get('Accept');
    if (body.length) headers['content-length'] = String(body.length);
    let outbound = { method: req.method, protocol: target.protocol, hostname: target.hostname.replace(/^\[|\]$/g, ''), port: target.port ? Number(target.port) : undefined, path: target.pathname, query, headers, body };
    if (!isLocalhostUrl(target)) outbound = await signer(outbound, config.region);
    return send(outbound, target.pathname + target.search, config.timeoutMs);
  };
}

/**
 * Lee los bytes originales sin interpretar el JSON.
 * @param {import('express').Request} req Flujo HTTP entrante.
 * @returns {Promise<Buffer>} Cuerpo completo sin cambios.
 * @throws {Error} Si se interrumpe la lectura.
 */
async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/**
 * Envía la petición ya firmada y comprueba la respuesta del servicio.
 * @param {object} request Petición con headers definitivos.
 * @param {string} path Ruta y query originales.
 * @param {number} timeoutMs Plazo máximo en milisegundos.
 * @returns {Promise<object>} Estado, tipo de contenido y bytes recibidos.
 * @throws {Error} Si hay timeout, error de red o respuesta inesperada.
 */
function send(request, path, timeoutMs) {
  return new Promise((resolve, reject) => {
    const transport = request.protocol === 'https:' ? https : http;
    const outgoing = transport.request({
      protocol: request.protocol, hostname: request.hostname, port: request.port,
      method: request.method, path, headers: request.headers,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', reject);
      response.on('aborted', () => reject(new Error('Respuesta del servicio interrumpida.')));
      response.on('end', () => {
        const body = Buffer.concat(chunks);
        const status = response.statusCode;
        const contentType = response.headers['content-type'];
        const successStatus = { GET: 200, POST: 201, PATCH: 200, DELETE: 204 }[request.method];
        if (![successStatus, 400, 404, 500].includes(status) ||
            (status !== 204 && (!contentType || !/^application\/json(?:\s*;|$)/i.test(contentType)))) {
          return reject(new Error('Respuesta inesperada del servicio.'));
        }
        if (status !== 204) {
          try {
            const value = JSON.parse(body.toString('utf8'));
            if (!value || typeof value !== 'object' || Array.isArray(value) ||
                (status >= 400 && (typeof value.code !== 'string' || typeof value.message !== 'string'))) {
              throw new Error('Formato inesperado.');
            }
          } catch (error) {
            return reject(new Error('JSON inválido en la respuesta del servicio.'));
          }
        }
        return resolve({ status, contentType, body });
      });
    });
    const timer = setTimeout(() => outgoing.destroy(new Error('Timeout del servicio.')), timeoutMs);
    outgoing.on('close', () => clearTimeout(timer));
    outgoing.on('error', reject);
    outgoing.end(request.body);
  });
}

module.exports = { createTaskServiceClient };
