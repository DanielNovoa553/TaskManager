'use strict';

const express = require('express');
const { Readable } = require('node:stream');
const {
  execute,
  GraphQLError,
  parse,
  specifiedRules,
  validate,
} = require('graphql');
const { createTaskSchema } = require('../graphql/schema');

const schema = createTaskSchema();
const knownErrorCodes = new Set(['VALIDATION_ERROR', 'UNAUTHORIZED', 'NOT_FOUND', 'INTERNAL_ERROR']);
const maximumQueryFields = 30;

/**
 * Comprueba que un valor sea un objeto JSON no nulo.
 * @param {unknown} value Valor recibido.
 * @returns {value is Record<string, unknown>} Resultado de la comprobación.
 * @throws {void} No lanza errores.
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Traduce una operación GraphQL al contrato REST privado del servicio Go.
 * @param {Function} taskServiceClient Facade HTTP inyectada del servicio.
 * @param {import('express').Request} request Petición GraphQL autenticada.
 * @param {string} method Método HTTP del contrato interno.
 * @param {string} path Ruta interna y sus parámetros.
 * @param {object} [body] Datos JSON opcionales de la operación.
 * @returns {Promise<unknown>} Resultado JSON o null para una eliminación confirmada.
 * @throws {GraphQLError} Si el servicio devuelve error o falla la llamada.
 */
async function callTaskService(taskServiceClient, request, method, path, body) {
  const bodyBytes = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const serviceRequest = Readable.from(bodyBytes.length ? [bodyBytes] : []);
  Object.assign(serviceRequest, {
    method,
    originalUrl: path,
    userId: request.userId,
    requestId: request.requestId,
    get: (name) => getServiceHeader(name, bodyBytes.length > 0),
  });

  let response;
  try {
    response = await taskServiceClient(serviceRequest);
  } catch (error) {
    console.error(JSON.stringify({ requestId: request.requestId, error: error.message, stack: error.stack }));
    throw new GraphQLError('Ocurrió un error interno inesperado.', {
      extensions: { code: 'INTERNAL_ERROR' },
    });
  }

  if (response.status === 204) return null;
  const payload = JSON.parse(response.body.toString('utf8'));
  if (response.status >= 400) {
    const code = knownErrorCodes.has(payload.code) ? payload.code : 'INTERNAL_ERROR';
    const message = code === 'INTERNAL_ERROR'
      ? 'Ocurrió un error interno inesperado.'
      : payload.message;
    throw new GraphQLError(message, { extensions: { code } });
  }
  return payload;
}

/**
 * Devuelve solo los headers permitidos para la petición interna.
 * @param {string} name Nombre del header solicitado.
 * @param {boolean} hasBody Indica si la petición incluye JSON.
 * @returns {string|undefined} Valor público del header o undefined.
 * @throws {void} No lanza errores.
 */
function getServiceHeader(name, hasBody) {
  if (name.toLowerCase() === 'content-type' && hasBody) return 'application/json';
  if (name.toLowerCase() === 'accept') return 'application/json';
  return undefined;
}

/**
 * Crea los resolvers que delegan operaciones de tarea al servicio existente.
 * @param {Function} taskServiceClient Facade HTTP inyectada del servicio.
 * @returns {object} Resolutores de Query y Mutation.
 * @throws {TypeError} Si el cliente del servicio no es una función.
 */
function createResolvers(taskServiceClient) {
  if (typeof taskServiceClient !== 'function') {
    throw new TypeError('Se requiere un cliente válido del servicio de tareas.');
  }
  /**
   * Resuelve la página del usuario autenticado sin interpretar su cursor.
   * @param {{limit?: number, cursor?: string | null}} args Filtros de paginación.
   * @param {{request: import('express').Request}} context Contexto autenticado.
   * @returns {Promise<unknown>} Página devuelta por el servicio Go.
   * @throws {GraphQLError} Si el servicio devuelve error.
   */
  function resolveTasks({ limit = 20, cursor }, { request }) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor !== undefined && cursor !== null) query.set('cursor', cursor);
    return callTaskService(taskServiceClient, request, 'GET', `/tasks?${query.toString()}`);
  }
  /**
   * Crea una tarea con los únicos campos editables del contrato.
   * @param {{input: {title: string, description?: string | null}}} args Datos de creación.
   * @param {{request: import('express').Request}} context Contexto autenticado.
   * @returns {Promise<unknown>} Tarea creada por el servicio Go.
   * @throws {GraphQLError} Si el servicio devuelve error.
   */
  function resolveCreateTask({ input }, { request }) {
    const body = { title: input.title };
    if (typeof input.description === 'string') body.description = input.description;
    return callTaskService(taskServiceClient, request, 'POST', '/tasks', body);
  }
  /**
   * Actualiza el estado de una tarea en nombre del usuario autenticado.
   * @param {{id: string, completed: boolean}} args Identificador y nuevo estado.
   * @param {{request: import('express').Request}} context Contexto autenticado.
   * @returns {Promise<unknown>} Tarea actualizada por el servicio Go.
   * @throws {GraphQLError} Si el servicio devuelve error.
   */
  function resolveUpdateTask({ id, completed }, { request }) {
    return callTaskService(
      taskServiceClient,
      request,
      'PATCH',
      `/tasks/${encodeURIComponent(id)}`,
      { completed },
    );
  }
  /**
   * Elimina una tarea y devuelve true solo tras confirmación del servicio.
   * @param {{id: string}} args Identificador de la tarea.
   * @param {{request: import('express').Request}} context Contexto autenticado.
   * @returns {Promise<boolean>} Confirmación de eliminación.
   * @throws {GraphQLError} Si el servicio devuelve error.
   */
  async function resolveDeleteTask({ id }, { request }) {
    await callTaskService(taskServiceClient, request, 'DELETE', `/tasks/${encodeURIComponent(id)}`);
    return true;
  }
  return {
    tasks: resolveTasks,
    createTask: resolveCreateTask,
    updateTask: resolveUpdateTask,
    deleteTask: resolveDeleteTask,
  };
}

/**
 * Reduce los errores GraphQL a mensajes públicos y códigos estables.
 * @param {object} result Resultado de ejecución GraphQL.
 * @param {import('express').Request} request Petición que permite registrar fallos internos.
 * @returns {object} Resultado con errores públicos normalizados.
 * @throws {void} No lanza errores.
 */
function normalizeGraphqlResult(result, request) {
  if (!result.errors) return result;
  return {
    ...result,
    errors: result.errors.map((error) => {
      const code = error.extensions?.code;
      const isKnown = knownErrorCodes.has(code);
      if (!isKnown && error.path) {
        console.error(JSON.stringify({
          requestId: request.requestId,
          error: error.message,
          stack: error.stack,
        }));
      }
      const publicCode = isKnown ? code : (error.path ? 'INTERNAL_ERROR' : 'GRAPHQL_VALIDATION_ERROR');
      const message = isKnown
        ? error.message
        : (error.path ? 'Ocurrió un error interno inesperado.' : error.message);
      const formatted = { message, extensions: { code: publicCode } };
      if (error.locations) formatted.locations = error.locations;
      if (error.path) formatted.path = error.path;
      return formatted;
    }),
  };
}

/**
 * Limita el número de campos para evitar operaciones con demasiadas llamadas.
 * @param {import('graphql').ValidationContext} context Contexto de validación.
 * @returns {import('graphql').ASTVisitor} Visitante que cuenta los campos.
 * @throws {void} No lanza errores.
 */
function limitQueryFields(context) {
  let fieldCount = 0;
  return {
    Field(node) {
      fieldCount += 1;
      if (fieldCount === maximumQueryFields + 1) {
        context.reportError(new GraphQLError(
          `La consulta no puede superar ${maximumQueryFields} campos.`,
          { nodes: node },
        ));
      }
    },
  };
}

/**
 * Expone GraphQL autenticado en POST /graphql y valida su sobre HTTP.
 * @param {Function} taskServiceClient Facade HTTP inyectada del servicio.
 * @returns {import('express').Router} Router GraphQL.
 * @throws {TypeError} Si el cliente del servicio no es una función.
 */
function graphqlRoutes(taskServiceClient) {
  const router = express.Router({ caseSensitive: true, strict: true });
  const rootValue = createResolvers(taskServiceClient);
  /**
   * Valida y ejecuta una operación GraphQL autenticada.
   * @param {import('express').Request} req Petición HTTP con query y variables.
   * @param {import('express').Response} res Respuesta HTTP.
   * @param {import('express').NextFunction} next Siguiente manejador Express.
   * @returns {Promise<void>} Envía el resultado o delega el error.
   * @throws {Error} Si la ejecución falla fuera del contrato GraphQL.
   */
  async function handleGraphqlRequest(req, res, next) {
    const { query, variables, operationName } = req.body || {};
    if (
      typeof query !== 'string'
      || (variables !== undefined && !isRecord(variables))
      || (operationName !== undefined && typeof operationName !== 'string')
    ) {
      return res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: 'El cuerpo debe incluir query y variables GraphQL válidas.',
      });
    }

    try {
      let document;
      try {
        document = parse(query, { maxTokens: 1000 });
      } catch (error) {
        return res.status(200).json(normalizeGraphqlResult({ errors: [error] }, req));
      }
      const validationErrors = validate(schema, document, [...specifiedRules, limitQueryFields]);
      const result = validationErrors.length
        ? { errors: validationErrors }
        : await execute({
          schema,
          document,
          rootValue,
          contextValue: { request: req },
          variableValues: variables,
          operationName,
        });
      return res.status(200).json(normalizeGraphqlResult(result, req));
    } catch (error) {
      return next(error);
    }
  }
  router.post('/graphql', express.json({ limit: '32kb' }), handleGraphqlRequest);
  return router;
}

module.exports = { graphqlRoutes };
