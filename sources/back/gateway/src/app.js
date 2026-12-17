'use strict';

const express = require('express');
const { logger } = require('./middlewares/logger');
const { cors } = require('./middlewares/cors');
const { authenticate } = require('./middlewares/authenticate');
const { errorHandler } = require('./middlewares/errorHandler');
const { graphqlRoutes } = require('./routes/graphql');
const { taskRoutes } = require('./routes/tasks');
const { sendError } = require('./errors');

/**
 * Compone la aplicación con sus dependencias explícitas.
 * @param {object} options Origen, verificador y cliente del servicio.
 * @returns {import('express').Express} Aplicación lista para escuchar.
 * @throws {Error} Si no se pueden registrar los middlewares.
 */
function createApp({ allowedOrigin, verifier, taskServiceClient }) {
  const app = express();
  app.disable('x-powered-by');
  app.enable('case sensitive routing');
  app.enable('strict routing');
  // PATTERN: Chain of Responsibility
  app.use(logger);
  app.use(cors(allowedOrigin));
  app.use(authenticate(verifier));
  app.use((req, res, next) => {
    if (req.method === 'HEAD') return sendError(res, 404, 'NOT_FOUND', 'La ruta solicitada no existe.');
    return next();
  });
  app.use(graphqlRoutes(taskServiceClient));
  app.use(taskRoutes(taskServiceClient));
  app.use((req, res) => sendError(res, 404, 'NOT_FOUND', 'La ruta solicitada no existe.'));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
