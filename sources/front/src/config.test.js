import { describe, expect, it } from 'vitest';
import { ConfigurationError, getApiBaseUrl, getPublicConfig } from './config.js';

const publicEnv = {
  VITE_API_BASE_URL: 'https://gateway.example.test/api/',
  VITE_COGNITO_USER_POOL_ID: 'pool_id',
  VITE_COGNITO_USER_POOL_CLIENT_ID: 'public_client_id',
  VITE_COGNITO_DOMAIN: 'https://tasks.auth.example.test/',
  VITE_COGNITO_REDIRECT_SIGN_IN: 'https://tasks.example.test/',
  VITE_COGNITO_REDIRECT_SIGN_OUT: 'https://tasks.example.test/',
  VITE_COGNITO_OAUTH_SCOPES: 'openid,email,profile,aws.cognito.signin.user.admin',
};

describe('public frontend configuration', () => {
  it('normalizes the API path and Cognito host without changing public settings', () => {
    expect(getPublicConfig(publicEnv)).toEqual({
      apiBaseUrl: 'https://gateway.example.test/api',
      userPoolId: 'pool_id',
      userPoolClientId: 'public_client_id',
      cognitoDomain: 'tasks.auth.example.test',
      redirectSignIn: 'https://tasks.example.test/',
      redirectSignOut: 'https://tasks.example.test/',
      oauthScopes: ['openid', 'email', 'profile', 'aws.cognito.signin.user.admin'],
    });
  });

  it('rejects insecure remote gateway URLs and permits loopback development', () => {
    expect(() => getApiBaseUrl({ VITE_API_BASE_URL: 'http://gateway.example.test' }))
      .toThrow(ConfigurationError);
    expect(getApiBaseUrl({ VITE_API_BASE_URL: 'http://127.0.0.1:8080/api' }))
      .toBe('http://127.0.0.1:8080/api');
  });

  it('requires all Cognito OAuth scopes and HTTPS redirects outside loopback', () => {
    expect(() => getPublicConfig({
      ...publicEnv,
      VITE_COGNITO_OAUTH_SCOPES: 'openid,email,profile',
    })).toThrow(/openid, email, profile y aws\.cognito\.signin\.user\.admin/);
    expect(() => getPublicConfig({
      ...publicEnv,
      VITE_COGNITO_REDIRECT_SIGN_IN: 'http://tasks.example.test/',
    })).toThrow(/debe usar HTTPS/);
  });

  it('reports the exact required variable when configuration is absent', () => {
    expect(() => getApiBaseUrl({})).toThrow('VITE_API_BASE_URL: es obligatoria.');
  });
});
