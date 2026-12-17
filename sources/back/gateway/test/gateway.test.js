'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/app');
const { createTaskServiceClient } = require('../src/services/taskServiceClient');

const future = () => Math.floor(Date.now() / 1000) + 3600;

/**
 * Inicia un servidor efímero y lo cierra al terminar la prueba.
 * @param {object} t Contexto de prueba.
 * @param {Function} handler Manejador HTTP.
 * @returns {Promise<string>} URL local del servidor.
 * @throws {Error} Si no puede escuchar.
 */
async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}`;
}

/**
 * Construye un gateway local con verificador y servicio de prueba.
 * @param {object} t Contexto de prueba.
 * @param {Function} service Manejador del servicio simulado.
 * @param {object} verifier Verificador de tokens simulado.
 * @param {number} timeoutMs Tiempo máximo de la llamada.
 * @returns {Promise<string>} URL local del gateway.
 * @throws {Error} Si no puede iniciar los servidores.
 */
async function gateway(t, service, verifier = { verify: async () => ({ sub: 'usuario-verificado', token_use: 'id', exp: future() }) }, timeoutMs = 1000) {
  const serviceUrl = new URL(await listen(t, service));
  const client = createTaskServiceClient({ serviceUrl, timeoutMs });
  return listen(t, createApp({ allowedOrigin: 'http://localhost:5173', verifier, taskServiceClient: client }));
}

test('CORS permite preflight sin token y limita el origen', async (t) => {
  const base = await gateway(t, () => assert.fail('No debe llamar al servicio'));
  const options = { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } };
  const ok = await fetch(`${base}/tasks`, options);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.match(ok.headers.get('access-control-allow-headers'), /Authorization/);
  const denied = await fetch(`${base}/tasks`, { ...options, headers: { Origin: 'https://otro.example' } });
  assert.equal(denied.status, 204);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('rechaza tokens ausentes, inválidos, sin sub, sin exp o que no son ID', async (t) => {
  const verifier = {
    async verify(token) {
      if (token === 'invalid') throw new Error('invalido');
      if (token === 'access') return { token_use: 'access', sub: 'a', exp: future() };
      if (token === 'no-sub') return { token_use: 'id', exp: future() };
      if (token === 'no-exp') return { token_use: 'id', sub: 'a' };
      if (token === 'expired') return { token_use: 'id', sub: 'a', exp: 1 };
      return { token_use: 'id', sub: 'a', exp: future() };
    },
  };
  const base = await gateway(t, () => assert.fail('No debe llamar al servicio'), verifier);
  for (const authorization of ['', 'Basic abc', 'Bearer invalid', 'Bearer access', 'Bearer no-sub', 'Bearer no-exp', 'Bearer expired']) {
    const response = await fetch(`${base}/tasks`, { headers: authorization ? { authorization } : {} });
    assert.equal(response.status, 401, authorization);
    assert.deepEqual(await response.json(), { code: 'UNAUTHORIZED', message: 'El token de Cognito es obligatorio y debe ser válido.' });
  }
});

test('reenvía método, query y bytes originales; sustituye identidad y filtra headers', async (t) => {
  let observed;
  const base = await gateway(t, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    observed = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() };
    res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end('{"id":"respuesta"}');
  });
  const body = '{ "title" : "café", "description": "\\u00f1" }';
  const response = await fetch(`${base}/tasks?cursor=a%2Bb&limit=2&x=1&x=2`, {
    method: 'POST',
    headers: { authorization: 'Bearer valid', 'x-user-id': 'atacante', 'x-otro': 'privado', cookie: 'secreto=1', 'content-type': 'application/json', accept: 'application/json' },
    body,
  });
  assert.equal(response.status, 201);
  assert.equal(await response.text(), '{"id":"respuesta"}');
  assert.equal(observed.method, 'POST');
  assert.equal(observed.url, '/tasks?cursor=a%2Bb&limit=2&x=1&x=2');
  assert.equal(observed.body, body);
  assert.equal(observed.headers['x-user-id'], 'usuario-verificado');
  assert.ok(observed.headers['x-request-id']);
  assert.equal(observed.headers.authorization, undefined);
  assert.equal(observed.headers.cookie, undefined);
  assert.equal(observed.headers['x-otro'], undefined);
  assert.equal(observed.headers['content-type'], 'application/json');
});

test('transmite validaciones, 404 y 204 del servicio; rutas desconocidas son 404', async (t) => {
  const id = '0190f5c2-8b3a-7c4d-9e21-4f6a7b8c9d0e';
  const base = await gateway(t, (req, res) => {
    if (req.method === 'DELETE') return res.writeHead(204).end();
    const status = req.method === 'PATCH' ? 404 : 400;
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: status === 400 ? 'VALIDATION_ERROR' : 'NOT_FOUND', message: 'Error de prueba' }));
  });
  const headers = { authorization: 'Bearer valid', origin: 'http://localhost:5173' };
  const invalid = await fetch(`${base}/tasks?limit=0`, { headers });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).code, 'VALIDATION_ERROR');
  assert.equal(invalid.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const missing = await fetch(`${base}/tasks/${id}`, { method: 'PATCH', headers, body: '{}' });
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'NOT_FOUND');
  const deleted = await fetch(`${base}/tasks/${id}`, { method: 'DELETE', headers });
  assert.equal(deleted.status, 204);
  assert.equal(await deleted.text(), '');
  for (const [path, method] of [['/missing', 'GET'], ['/tasks', 'PUT'], ['/tasks', 'HEAD'], ['/TASKS', 'GET'], ['/tasks/', 'GET']]) {
    const notFound = await fetch(`${base}${path}`, { method, headers });
    assert.equal(notFound.status, 404, `${method} ${path}`);
  }
  const malformed = await fetch(`${base}/tasks/%ZZ`, { method: 'DELETE', headers });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).code, 'VALIDATION_ERROR');
});

test('GraphQL delega lista y mutaciones al servicio usando la identidad verificada', async (t) => {
  const task = {
    id: '0190f5c2-8b3a-7c4d-9e21-4f6a7b8c9d0e',
    title: 'Comprar café',
    description: 'Integral',
    completed: false,
    createdAt: '2026-12-16T14:30:00Z',
  };
  const observed = [];
  const base = await gateway(t, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    observed.push({
      method: req.method,
      url: req.url,
      userId: req.headers['x-user-id'],
      body: Buffer.concat(chunks).toString(),
    });
    if (req.method === 'DELETE') return res.writeHead(204).end();
    const body = req.method === 'GET'
      ? { items: [task], nextCursor: null }
      : req.method === 'PATCH'
        ? { ...task, ...JSON.parse(Buffer.concat(chunks).toString()) }
        : task;
    return res.writeHead(req.method === 'POST' ? 201 : 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
  const headers = { authorization: 'Bearer valid', 'content-type': 'application/json' };
  const send = async (operationName, query, variables) => fetch(`${base}/graphql`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ operationName, query, variables }),
  });

  const listed = await send(
    'ListTasks',
    'query ListTasks($limit: Int!, $cursor: String) { tasks(limit: $limit, cursor: $cursor) { items { id title description completed createdAt } nextCursor } }',
    { limit: 2, cursor: 'opaque +/token' },
  );
  assert.equal(listed.status, 200);
  assert.deepEqual((await listed.json()).data.tasks.items, [task]);
  assert.equal(observed[0].method, 'GET');
  assert.equal(new URL(`http://localhost${observed[0].url}`).searchParams.get('cursor'), 'opaque +/token');
  assert.equal(observed[0].userId, 'usuario-verificado');

  const created = await send(
    'CreateTask',
    'mutation CreateTask($input: CreateTaskInput!) { createTask(input: $input) { id title description completed createdAt } }',
    { input: { title: 'Comprar café', description: 'Integral' } },
  );
  assert.deepEqual((await created.json()).data.createTask, task);
  assert.deepEqual(JSON.parse(observed[1].body), { title: 'Comprar café', description: 'Integral' });

  const updated = await send(
    'UpdateTask',
    'mutation UpdateTask($id: ID!, $completed: Boolean!) { updateTask(id: $id, completed: $completed) { id title description completed createdAt } }',
    { id: task.id, completed: true },
  );
  assert.equal((await updated.json()).data.updateTask.completed, true);
  assert.equal(observed[2].method, 'PATCH');
  assert.deepEqual(JSON.parse(observed[2].body), { completed: true });

  const deleted = await send(
    'DeleteTask',
    'mutation DeleteTask($id: ID!) { deleteTask(id: $id) }',
    { id: task.id },
  );
  assert.deepEqual((await deleted.json()).data, { deleteTask: true });
  assert.equal(observed[3].method, 'DELETE');
});

test('GraphQL exige Cognito y no permite elegir la identidad del usuario', async (t) => {
  let serviceCalls = 0;
  const base = await gateway(t, () => {
    serviceCalls += 1;
    assert.fail('La consulta inválida no debe llamar al servicio');
  });
  const query = 'query { tasks(userId: "otro-usuario") { items { id } nextCursor } }';
  const body = JSON.stringify({ query });
  const unauthorized = await fetch(`${base}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  assert.equal(unauthorized.status, 401);

  const invalid = await fetch(`${base}/graphql`, {
    method: 'POST',
    headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
    body,
  });
  assert.equal(invalid.status, 200);
  assert.equal((await invalid.json()).errors[0].extensions.code, 'GRAPHQL_VALIDATION_ERROR');
  assert.equal(serviceCalls, 0);
});

test('GraphQL rechaza JSON malformado y consultas que exceden el límite de campos', async (t) => {
  let serviceCalls = 0;
  const base = await gateway(t, () => {
    serviceCalls += 1;
    assert.fail('La entrada inválida no debe llamar al servicio');
  });
  const headers = { authorization: 'Bearer valid', 'content-type': 'application/json' };
  const malformed = await fetch(`${base}/graphql`, {
    method: 'POST',
    headers,
    body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).code, 'VALIDATION_ERROR');

  const fields = Array.from({ length: 31 }, (_, index) => `field${index}: __typename`).join(' ');
  const limited = await fetch(`${base}/graphql`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query: `query TooManyFields { ${fields} }` }),
  });
  assert.equal(limited.status, 200);
  assert.equal((await limited.json()).errors[0].extensions.code, 'GRAPHQL_VALIDATION_ERROR');
  assert.equal(serviceCalls, 0);
});

test('GraphQL conserva errores públicos del servicio sin exponer errores internos', async (t) => {
  const base = await gateway(t, (req, res) => {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'NOT_FOUND', message: 'La tarea solicitada no existe.' }));
  });
  const response = await fetch(`${base}/graphql`, {
    method: 'POST',
    headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
    body: JSON.stringify({
      operationName: 'UpdateTask',
      query: 'mutation UpdateTask($id: ID!, $completed: Boolean!) { updateTask(id: $id, completed: $completed) { id } }',
      variables: { id: '0190f5c2-8b3a-7c4d-9e21-4f6a7b8c9d0e', completed: true },
    }),
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.errors[0].extensions.code, 'NOT_FOUND');
  assert.equal(result.errors[0].message, 'La tarea solicitada no existe.');
});

test('convierte timeout, fallo de red y respuesta inesperada en 500', async (t) => {
  const headers = { authorization: 'Bearer valid' };
  const slow = await gateway(t, () => {}, undefined, 30);
  let response = await fetch(`${slow}/tasks`, { headers });
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, 'INTERNAL_ERROR');
  const invalid = await gateway(t, (req, res) => res.writeHead(200, { 'Content-Type': 'application/json' }).end('no-json'));
  response = await fetch(`${invalid}/tasks`, { headers });
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, 'INTERNAL_ERROR');
  const portServer = http.createServer();
  await new Promise((resolve) => portServer.listen(0, '127.0.0.1', resolve));
  const port = portServer.address().port;
  await new Promise((resolve) => portServer.close(resolve));
  const client = createTaskServiceClient({ serviceUrl: new URL(`http://127.0.0.1:${port}`), timeoutMs: 1000 });
  const offline = await listen(t, createApp({ allowedOrigin: 'http://localhost:5173', verifier: { verify: async () => ({ sub: 'a', token_use: 'id', exp: future() }) }, taskServiceClient: client }));
  response = await fetch(`${offline}/tasks`, { headers });
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, 'INTERNAL_ERROR');
});
