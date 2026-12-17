'use strict';

/**
 * Crea el middleware CORS para un único origen y preflight sin autenticación.
 * @param {string} allowedOrigin Origen exacto permitido.
 * @returns {import('express').RequestHandler} Middleware CORS.
 * @throws {Error} Si falla la escritura de la respuesta.
 */
function cors(allowedOrigin) {
  return (req, res, next) => {
    res.vary('Origin');
    if (req.get('Origin') === allowedOrigin) {
      res.set('Access-Control-Allow-Origin', allowedOrigin);
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  };
}

module.exports = { cors };
