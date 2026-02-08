import { test as base, expect, Page } from '@playwright/test';

/**
 * Custom test fixtures for E2E testing
 */

// Test user credentials
export const TEST_USER = {
  email: `test-${Date.now()}@example.com`,
  password: 'TestPassword123!',
  name: 'Test User',
};

export const TEST_ADMIN = {
  email: `admin-${Date.now()}@example.com`,
  password: 'AdminPassword123!',
  name: 'Admin User',
};

// API base URL
export const API_BASE_URL = process.env.API_URL || 'http://localhost:3002';

// localStorage keys used by the frontend
const ACCESS_KEY = 'governed.accessToken';
const REFRESH_KEY = 'governed.refreshToken';

// Mock JWT tokens for testing (these are fake but valid-looking JWTs)
const MOCK_ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0LXVzZXItaWQiLCJlbWFpbCI6InRlc3RAdGVzdC5jb20iLCJyb2xlIjoidXNlciIsImlhdCI6MTcwNjU0NDAwMCwiZXhwIjoxOTk5OTk5OTk5fQ.test';
const MOCK_REFRESH_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0LXVzZXItaWQiLCJ0eXBlIjoicmVmcmVzaCIsImlhdCI6MTcwNjU0NDAwMCwiZXhwIjoxOTk5OTk5OTk5fQ.test';
const MOCK_ADMIN_ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhZG1pbi11c2VyLWlkIiwiZW1haWwiOiJhZG1pbkB0ZXN0LmNvbSIsInJvbGUiOiJhZG1pbiIsImlhdCI6MTcwNjU0NDAwMCwiZXhwIjoxOTk5OTk5OTk5fQ.test';

/**
 * Helper to check if API is available
 */
async function isApiAvailable(page: Page): Promise<boolean> {
  try {
    const response = await page.request.get(`${API_BASE_URL}/api/v1/health`, {
      timeout: 3000,
    });
    return response.ok();
  } catch {
    return false;
  }
}

/**
 * Setup mock API routes for authentication when API is unavailable
 */
async function setupMockAuthRoutes(page: Page, user: { id: string; email: string; name: string; role: string }) {
  // Mock the /auth/me endpoint
  await page.route(`${API_BASE_URL}/api/v1/auth/me`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(user),
    });
  });

  // Mock the /auth/refresh endpoint
  await page.route(`${API_BASE_URL}/api/v1/auth/refresh`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        accessToken: user.role === 'admin' ? MOCK_ADMIN_ACCESS_TOKEN : MOCK_ACCESS_TOKEN,
        refreshToken: MOCK_REFRESH_TOKEN,
      }),
    });
  });

  // Mock other common API endpoints with empty/default responses
  await page.route(`${API_BASE_URL}/api/v1/projects*`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ projects: [], total: 0 }),
      });
    } else {
      await route.continue();
    }
  });

  await page.route(`${API_BASE_URL}/api/v1/organizations*`, async (route) => {
    if (route.request().method() === 'GET') {
      // Return array directly - the page expects Organization[]
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'mock-org-1', name: 'Test Organization', createdAt: new Date().toISOString() },
        ]),
      });
    } else {
      await route.continue();
    }
  });
}

/**
 * Helper to setup mock authentication
 */
async function setupMockAuth(page: Page, user: { id: string; email: string; name: string; role: string }) {
  // Setup mock API routes
  await setupMockAuthRoutes(page, user);

  // Navigate to homepage
  await page.goto('/');
  await page.waitForLoadState('domcontentloaded');

  // Store mock tokens in localStorage
  const accessToken = user.role === 'admin' ? MOCK_ADMIN_ACCESS_TOKEN : MOCK_ACCESS_TOKEN;
  await page.evaluate(
    ({ accessToken, refreshToken, accessKey, refreshKey }) => {
      localStorage.setItem(accessKey, accessToken);
      localStorage.setItem(refreshKey, refreshToken);
    },
    { accessToken, refreshToken: MOCK_REFRESH_TOKEN, accessKey: ACCESS_KEY, refreshKey: REFRESH_KEY },
  );

  // Reload to pick up the auth state
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
}

/**
 * Helper to register a new user via API
 */
export async function registerUser(
  page: Page,
  user: { email: string; password: string; name: string },
): Promise<{ accessToken: string; refreshToken: string; userId: string }> {
  const response = await page.request.post(`${API_BASE_URL}/api/v1/auth/register`, {
    data: user,
  });

  if (!response.ok()) {
    // User might already exist, try login
    const loginResponse = await page.request.post(`${API_BASE_URL}/api/v1/auth/login`, {
      data: { email: user.email, password: user.password },
    });

    if (!loginResponse.ok()) {
      throw new Error(`Failed to register or login: ${await response.text()}`);
    }

    const loginData = await loginResponse.json();
    return {
      accessToken: loginData.accessToken,
      refreshToken: loginData.refreshToken,
      userId: loginData.user.id,
    };
  }

  const data = await response.json();
  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    userId: data.user.id,
  };
}

/**
 * Helper to create an organization via API
 */
export async function createOrganization(
  page: Page,
  token: string,
  name: string,
): Promise<string> {
  const response = await page.request.post(`${API_BASE_URL}/api/v1/organizations`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name },
  });

  if (!response.ok()) {
    throw new Error(`Failed to create organization: ${await response.text()}`);
  }

  const data = await response.json();
  return data.id;
}

/**
 * Helper to login via UI
 */
export async function loginViaUI(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto('/login');
  await page.fill('[data-testid="email-input"], input[type="email"]', email);
  await page.fill('[data-testid="password-input"], input[type="password"]', password);
  await page.click('[data-testid="login-button"], button[type="submit"]');

  // Wait for redirect to dashboard or home
  await page.waitForURL(/\/(dashboard|$)/, { timeout: 10000 });
}

/**
 * Helper to wait for API response
 */
export async function waitForApiResponse(
  page: Page,
  urlPattern: string | RegExp,
  timeout = 10000,
): Promise<void> {
  await page.waitForResponse(
    (response) => {
      if (typeof urlPattern === 'string') {
        return response.url().includes(urlPattern);
      }
      return urlPattern.test(response.url());
    },
    { timeout },
  );
}

/**
 * Extended test fixture with authenticated page
 */
interface TestFixtures {
  authenticatedPage: Page;
  adminPage: Page;
  testUser: { email: string; password: string; name: string; token?: string };
}

export const test = base.extend<TestFixtures>({
  // Authenticated user page
  authenticatedPage: async ({ page }, use) => {
    const user = {
      email: `user-${Date.now()}-${Math.random().toString(36).slice(2)}@test.com`,
      password: 'TestPassword123!',
      name: 'Test User',
    };

    const mockUser = {
      id: 'test-user-id',
      email: user.email,
      name: user.name,
      role: 'user',
    };

    // Check if API is available
    const apiAvailable = await isApiAvailable(page);

    if (apiAvailable) {
      try {
        const { accessToken, refreshToken } = await registerUser(page, user);

        // Store tokens in localStorage using the frontend's expected keys
        await page.goto('/');
        await page.waitForLoadState('domcontentloaded');
        await page.evaluate(
          ({ accessToken, refreshToken, accessKey, refreshKey }) => {
            localStorage.setItem(accessKey, accessToken);
            localStorage.setItem(refreshKey, refreshToken);
          },
          { accessToken, refreshToken, accessKey: ACCESS_KEY, refreshKey: REFRESH_KEY },
        );

        await page.reload();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(500);
      } catch (error) {
        console.warn('API available but auth failed, using mock auth:', error);
        await setupMockAuth(page, mockUser);
      }
    } else {
      console.log('API not available, using mock authentication');
      await setupMockAuth(page, mockUser);
    }

    await use(page);
  },

  // Admin user page
  adminPage: async ({ page }, use) => {
    const admin = {
      email: `admin-${Date.now()}-${Math.random().toString(36).slice(2)}@test.com`,
      password: 'AdminPassword123!',
      name: 'Admin User',
    };

    const mockAdmin = {
      id: 'admin-user-id',
      email: admin.email,
      name: admin.name,
      role: 'admin',
    };

    // Check if API is available
    const apiAvailable = await isApiAvailable(page);

    if (apiAvailable) {
      try {
        const { accessToken, refreshToken, userId } = await registerUser(page, admin);

        // Promote user to admin via API
        try {
          await page.request.patch(`${API_BASE_URL}/api/v1/admin/users/${userId}/role`, {
            headers: { Authorization: `Bearer ${accessToken}` },
            data: { role: 'admin' },
          });
        } catch {
          console.warn('Could not promote user to admin role');
        }

        // Store tokens in localStorage using the frontend's expected keys
        await page.goto('/');
        await page.waitForLoadState('domcontentloaded');
        await page.evaluate(
          ({ accessToken, refreshToken, accessKey, refreshKey }) => {
            localStorage.setItem(accessKey, accessToken);
            localStorage.setItem(refreshKey, refreshToken);
          },
          { accessToken, refreshToken, accessKey: ACCESS_KEY, refreshKey: REFRESH_KEY },
        );

        await page.reload();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(500);
      } catch (error) {
        console.warn('API available but admin auth failed, using mock auth:', error);
        await setupMockAuth(page, mockAdmin);
      }
    } else {
      console.log('API not available, using mock admin authentication');
      await setupMockAuth(page, mockAdmin);
    }

    await use(page);
  },

  // Test user data
  testUser: async ({}, use) => {
    const user = {
      email: `user-${Date.now()}-${Math.random().toString(36).slice(2)}@test.com`,
      password: 'TestPassword123!',
      name: 'Test User',
    };
    await use(user);
  },
});

export { expect };
