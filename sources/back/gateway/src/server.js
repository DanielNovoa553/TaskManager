'use strict';

const { loadConfig } = require('./config');
const { createCognitoVerifier } = require('./auth/cognitoVerifier');
const { createTaskServiceClient } = require('./services/taskServiceClient');
const { createApp } = require('./app');

const config = loadConfig(process.env);
const app = createApp({
  allowedOrigin: config.allowedOrigin,
  verifier: createCognitoVerifier(config.userPoolId, config.clientId),
  taskServiceClient: createTaskServiceClient(config),
});
app.listen(config.port, '0.0.0.0', () => console.log(JSON.stringify({ message: 'Gateway iniciado', port: config.port })));
