import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../../App.jsx';
import { AuthProvider } from '../AuthProvider.jsx';
import UserHeader from '../UserHeader.jsx';
import SignInPage from '../SignInPage.jsx';

const testUser = {
  sub: 'test-user',
  name: 'Persona de prueba',
  email: 'persona@example.test',
};

/**
 * Construye un cliente Cognito mínimo para probar la sesión.
 * @param {object | null} initialUser Perfil de inicio o null.
 * @returns {object} Operaciones asíncronas de autenticación controladas por mocks.
 * @throws {void} No lanza errores.
 */
function createAuthClient(initialUser = null) {
  return {
    getCurrentUser: vi.fn(async () => initialUser),
    getIdToken: vi.fn(async () => 'test-id-token'),
    signInWithGoogle: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    listenToAuth: vi.fn(() => () => {}),
  };
}

describe('vistas de autenticación', () => {
  it('inicia el flujo de Google desde una sesión cerrada', async () => {
    const authClient = createAuthClient();
    render(
      <AuthProvider authClient={authClient}>
        <SignInPage />
      </AuthProvider>,
    );

    const signInButton = await screen.findByRole('button', { name: /continuar con google/i });
    fireEvent.click(signInButton);
    expect(authClient.signInWithGoogle).toHaveBeenCalledOnce();
  });

  it('muestra el nombre y correo de la sesión y permite salir', async () => {
    const authClient = createAuthClient(testUser);
    render(
      <AuthProvider authClient={authClient}>
        <UserHeader user={testUser} onSignOut={authClient.signOut} />
      </AuthProvider>,
    );

    expect(await screen.findByText('Persona de prueba')).toBeInTheDocument();
    expect(screen.getByText('persona@example.test')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /cerrar sesión/i }));
    await waitFor(() => expect(authClient.signOut).toHaveBeenCalledOnce());
  });

  it('vuelve al inicio de sesión tras una respuesta 401', async () => {
    const authClient = createAuthClient(testUser);
    const adapter = {
      listTasks: vi.fn(async () => {
        const error = new Error('La sesión expiró.');
        error.name = 'UnauthorizedError';
        throw error;
      }),
      createTask: vi.fn(),
      updateTask: vi.fn(),
      deleteTask: vi.fn(),
    };
    render(
      <AuthProvider authClient={authClient}>
        <App taskAdapter={adapter} />
      </AuthProvider>,
    );

    expect(await screen.findByRole('button', { name: /continuar con google/i })).toBeInTheDocument();
    expect(authClient.signOut).toHaveBeenCalledOnce();
  });
});
