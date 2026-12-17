'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, createHash } = require('node:crypto');
const { createCognitoVerifier } = require('../src/auth/cognitoVerifier');
const { isLocalhostUrl, signRequest } = require('../src/signing/sigv4');
const { loadConfig } = require('../src/config');
const { createTaskServiceClient } = require('../src/services/taskServiceClient');
const { Readable } = require('node:stream');

test('verificador Cognito comprueba firma, issuer, audiencia, tipo y expiración', async () => {
  const userPoolId = 'us-east-1_abc123';
  const issuer = `https://cognito-idp.us-east-1.amazonaws.com/${userPoolId}`;
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' };
  const verifier = createCognitoVerifier(userPoolId, 'client-id');
  verifier.cacheJwks({ keys: [jwk] }, userPoolId);
  const claims = { iss: issuer, aud: 'client-id', sub: 'usuario', token_use: 'id', exp: Math.floor(Date.now() / 1000) + 3600 };
  const token = (payload, key = privateKey) => {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key', typ: 'JWT' })).toString('base64url');
    const data = `${header}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
    return `${data}.${sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')}`;
  };
  assert.equal((await verifier.verify(token(claims))).sub, 'usuario');
  for (const changes of [{ iss: 'https://otro.example' }, { aud: 'otro' }, { token_use: 'access' }, { exp: 1 }]) {
    await assert.rejects(verifier.verify(token({ ...claims, ...changes })));
  }
  const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  await assert.rejects(verifier.verify(token(claims, otherKey)));
});

test('solo omite firma para los nombres locales exactos', () => {
  for (const url of ['http://localhost:8081', 'http://127.0.0.1:8081', 'http://[::1]:8081']) {
    assert.equal(isLocalhostUrl(new URL(url)), true, url);
  }
  for (const url of ['https://localhost.ejemplo.com', 'https://127.0.0.1.ejemplo.com', 'https://ejemplo.com']) {
    assert.equal(isLocalhostUrl(new URL(url)), false, url);
  }
});

test('SigV4 firma host, identidad, query y bytes exactos', async () => {
  const body = Buffer.from('{ "title": "café" }');
  const signed = await signRequest({
    method: 'POST', protocol: 'https:', hostname: 'example.lambda-url.us-east-1.on.aws',
    path: '/tasks', query: { cursor: 'a+b', x: ['1', '2'] },
    headers: { host: 'example.lambda-url.us-east-1.on.aws', 'x-user-id': 'usuario' }, body,
  }, 'us-east-1', async () => ({ accessKeyId: 'test-access', secretAccessKey: 'test-secret', sessionToken: 'test-session' }));
  assert.match(signed.headers.authorization, /^AWS4-HMAC-SHA256 Credential=test-access\//);
  assert.match(signed.headers.authorization, /SignedHeaders=.*host.*x-user-id/);
  assert.equal(signed.headers['x-amz-security-token'], 'test-session');
  assert.equal(signed.headers['x-amz-content-sha256'], createHash('sha256').update(body).digest('hex'));
  assert.deepEqual(signed.body, body);
});

test('el facade firma hosts remotos aunque contengan localhost', async () => {
  const body = Buffer.from('{ "title": "café" }');
  const req = Readable.from([body]);
  Object.assign(req, {
    method: 'POST', originalUrl: '/tasks?cursor=a%2Bb&x=1&x=2', userId: 'usuario', requestId: 'id',
    get: (name) => name === 'Content-Type' ? 'application/json' : undefined,
  });
  let observed;
  const client = createTaskServiceClient({
    serviceUrl: new URL('https://localhost.ejemplo.com/'), region: 'us-east-1', timeoutMs: 1000,
  }, async (request, region) => {
    observed = { request, region };
    throw new Error('firma interceptada');
  });
  await assert.rejects(client(req), /firma interceptada/);
  assert.equal(observed.region, 'us-east-1');
  assert.equal(observed.request.headers.host, 'localhost.ejemplo.com');
  assert.equal(observed.request.headers['x-user-id'], 'usuario');
  assert.deepEqual(observed.request.query, { cursor: 'a+b', x: ['1', '2'] });
  assert.deepEqual(observed.request.body, body);
});

test('configuración valida valores requeridos, URLs, puerto y timeout', () => {
  const env = {
    PORT: '8080', TASK_SERVICE_TIMEOUT_MS: '9000', TASK_SERVICE_URL: 'http://localhost:8081',
    COGNITO_USER_POOL_ID: 'us-east-1_abc123', COGNITO_CLIENT_ID: 'client-id', ALLOWED_ORIGIN: 'http://localhost:5173',
  };
  assert.equal(loadConfig(env).timeoutMs, 9000);
  for (const changes of [
    { PORT: '0' }, { TASK_SERVICE_TIMEOUT_MS: '-1' }, { COGNITO_CLIENT_ID: '' },
    { ALLOWED_ORIGIN: '*' }, { TASK_SERVICE_URL: 'http://localhost.ejemplo.com' },
    { TASK_SERVICE_URL: 'https://ejemplo.com?x=1' }, { TASK_SERVICE_URL: 'https://ejemplo.com' },
  ]) {
    assert.throws(() => loadConfig({ ...env, ...changes }));
  }
  assert.equal(loadConfig({ ...env, TASK_SERVICE_URL: 'https://ejemplo.com', AWS_REGION: 'us-east-1' }).region, 'us-east-1');
});
