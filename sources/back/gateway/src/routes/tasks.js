'use strict';

const express = require('express');

/**
 * Construye las rutas del contrato que delegan en el cliente del servicio.
 * @param {Function} taskServiceClient Cliente HTTP del servicio.
 * @returns {import('express').Router} Router de tareas.
 * @throws {Error} Si no se pueden registrar las rutas.
 */
function taskRoutes(taskServiceClient) {
  const router = express.Router({ caseSensitive: true, strict: true });
  const forward = async (req, res, next) => {
    try {
      const result = await taskServiceClient(req);
      if (result.contentType) res.set('Content-Type', result.contentType);
      return res.status(result.status).send(result.status === 204 ? undefined : result.body);
    } catch (error) {
      return next(error);
    }
  };
  router.route('/tasks').get(forward).post(forward);
  router.patch('/tasks/:id', forward);
  router.delete('/tasks/:id', forward);
  return router;
}

module.exports = { taskRoutes };
