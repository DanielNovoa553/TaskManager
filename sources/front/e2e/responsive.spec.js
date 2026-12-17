import { test, expect } from './fixtures.js';

/**
 * Inicia sesión en el proveedor E2E aislado antes de navegar a la SPA.
 * @param {import('@playwright/test').Page} page Página actual.
 * @param {boolean} signedOut Indica si debe empezar con sesión cerrada.
 * @returns {Promise<void>} Configura la sesión de prueba y abre la aplicación.
 * @throws {Error} Si la navegación no se completa.
 */
async function openApp(page, signedOut = false) {
  if (signedOut) {
    await page.addInitScript(() => sessionStorage.setItem('task-manager-e2e-signed-out', 'true'));
  }
  await page.goto('/');
}

test('permite iniciar sesión con Google en el entorno E2E y muestra las tareas propias', async function signInAndList({ page, taskApi }) {
  await openApp(page, true);
  await expect(page.getByRole('heading', { name: 'Tus tareas, en un solo lugar' })).toBeVisible();
  await page.getByRole('button', { name: /continuar con google/i }).click();

  await expect(page.getByText('Usuario de prueba')).toBeVisible();
  await expect(page.getByText('usuario@example.test')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis tareas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tarea E2E 1', exact: true })).toBeVisible();
});

test('carga las 45 tareas mediante cursores sin repetir solicitudes exitosas', async function paginatesAllTasks({ page, taskApi }) {
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'Tarea E2E 1', exact: true })).toBeVisible();

  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await page.locator('[data-task-id]').count() === 45) break;
    await page.getByTestId('task-list-sentinel').scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('[data-task-id]').count()).toBeGreaterThan(attempt * 20);
  }

  await expect(page.locator('[data-task-id]')).toHaveCount(45);
  expect(taskApi.listRequests.filter((cursor) => cursor !== null)).toEqual(['cursor-20', 'cursor-40']);
  await expect(page.getByText('Tarea E2E 45')).toBeVisible();
});

test('conserva la lista y permite reintentar una página fallida', async function retriesFailedPage({ page, taskApi }) {
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'Tarea E2E 1', exact: true })).toBeVisible();
  taskApi.failNextCursor = 'cursor-20';

  await page.getByTestId('task-list-sentinel').scrollIntoViewIfNeeded();
  await expect(page.getByRole('alert')).toContainText('No pudimos completar la solicitud.');
  await expect(page.locator('[data-task-id]')).toHaveCount(20);

  await page.getByRole('button', { name: /reintentar cargar más/i }).click();
  await expect(page.getByText('Tarea E2E 21')).toBeVisible();
  await expect(page.locator('[data-task-id]')).toHaveCount(40);
});

test('permite crear, completar y eliminar una tarea tras confirmación', async function managesTasks({ page, taskApi }) {
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'Tarea E2E 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /agregar tarea/i }).click();
  await page.getByLabel('Título').fill('Revisar el diseño');
  await page.getByLabel(/descripción/i).fill('Probar las acciones principales');
  await page.getByRole('button', { name: /crear tarea/i }).click();

  const title = page.getByRole('heading', { name: 'Revisar el diseño' });
  await expect(title).toBeVisible();
  await page.getByRole('button', { name: 'Completar Revisar el diseño' }).click();
  await expect(title.locator('s')).toBeVisible();

  await page.getByRole('button', { name: 'Eliminar Revisar el diseño' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Revisar el diseño');
  await dialog.getByRole('button', { name: /eliminar tarea/i }).click();
  await expect(title).toHaveCount(0);
});

test('adapta los controles a 320 px y respeta movimiento reducido', async function mobileAccessibility({ page, taskApi }) {
  await page.setViewportSize({ width: 320, height: 800 });
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'Tarea E2E 1', exact: true })).toBeVisible();

  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    buttonRects: Array.from(document.querySelectorAll('button')).map((button) => {
      const { width, height } = button.getBoundingClientRect();
      return { width, height };
    }),
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  expect(dimensions.buttonRects.every(({ width, height }) => width >= 44 && height >= 44)).toBe(true);

  await page.keyboard.press('Tab');
  const focusState = await page.evaluate(() => ({
    visible: document.activeElement.matches(':focus-visible'),
    outlineStyle: getComputedStyle(document.activeElement).outlineStyle,
  }));
  expect(focusState.visible).toBe(true);
  expect(focusState.outlineStyle).not.toBe('none');

  const normalTransition = await page.locator('.task-card').first().evaluate(
    (element) => getComputedStyle(element).transitionDuration,
  );
  const normalMilliseconds = normalTransition.endsWith('ms')
    ? Number.parseFloat(normalTransition)
    : Number.parseFloat(normalTransition) * 1000;
  expect(normalMilliseconds).toBeGreaterThanOrEqual(150);
  expect(normalMilliseconds).toBeLessThanOrEqual(250);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const transitionDuration = await page.locator('.task-card').first().evaluate(
    (element) => getComputedStyle(element).transitionDuration,
  );
  const reducedMilliseconds = transitionDuration.endsWith('ms')
    ? Number.parseFloat(transitionDuration)
    : Number.parseFloat(transitionDuration) * 1000;
  expect(reducedMilliseconds).toBeLessThanOrEqual(0.02);
});
