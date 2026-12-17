'use strict';

const { SignatureV4 } = require('@smithy/signature-v4');
const { HttpRequest } = require('@smithy/protocol-http');
const { Sha256 } = require('@aws-crypto/sha256-js');
const { defaultProvider } = require('@aws-sdk/credential-provider-node');

/**
 * Indica si la URL apunta exactamente a un host de loopback permitido.
 * @param {URL} url URL del servicio.
 * @returns {boolean} Si debe omitirse la firma para desarrollo local.
 * @throws {Error} Si no se recibe una URL.
 */
function isLocalhostUrl(url) {
  return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname);
}

/**
 * Firma con SigV4 una petición HTTP hacia una Function URL de Lambda.
 * @param {object} request Petición Smithy con método, URL, headers y cuerpo.
 * @param {string} region Región de AWS.
 * @param {Function} credentials Proveedor de credenciales de AWS.
 * @returns {Promise<object>} Petición firmada con los mismos bytes de cuerpo.
 * @throws {Error} Si faltan credenciales o falla la firma.
 */
async function signRequest(request, region, credentials = defaultProvider()) {
  const signer = new SignatureV4({ credentials, region, service: 'lambda', sha256: Sha256 });
  return signer.sign(new HttpRequest(request));
}

module.exports = { isLocalhostUrl, signRequest };
