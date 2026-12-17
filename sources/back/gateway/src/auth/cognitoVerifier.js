'use strict';

const { CognitoJwtVerifier } = require('aws-jwt-verify');

/**
 * Crea un verificador reutilizable de ID tokens de Cognito.
 * @param {string} userPoolId Identificador del User Pool.
 * @param {string} clientId Identificador del cliente esperado.
 * @returns {object} Verificador que comprueba firma y claims.
 * @throws {Error} Si la configuración de Cognito no es válida.
 */
function createCognitoVerifier(userPoolId, clientId) {
  return CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: 'id' });
}

module.exports = { createCognitoVerifier };
