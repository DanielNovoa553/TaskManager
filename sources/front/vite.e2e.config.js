import { fileURLToPath, URL } from 'node:url';
import { mergeConfig, defineConfig } from 'vite';
import baseConfig from './vite.config.js';

const authMockPath = fileURLToPath(new URL('./e2e/authClientMock.js', import.meta.url));

export default mergeConfig(
  baseConfig,
  defineConfig({
    resolve: {
      alias: [
        {
          find: './cognito.js',
          replacement: authMockPath,
        },
      ],
    },
  }),
);
