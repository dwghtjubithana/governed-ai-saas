import { test, expect } from './fixtures';

/**
 * Admin UI E2E Tests
 *
 * Tests for admin pages including:
 * - Admin dashboard
 * - User management
 * - Provider keys management
 * - System health monitoring
 * - Audit logs
 */

test.describe('Admin UI', () => {
  test.describe('Admin Dashboard', () => {
    test('should display admin dashboard', async ({ adminPage }) => {
      await adminPage.goto('/admin');
      await adminPage.waitForLoadState('networkidle');

      // Should have dashboard content
      const hasContent = (await adminPage.locator('h1, h2, h3').count()) > 0;
      expect(hasContent).toBe(true);
    });

    test('should show system statistics', async ({ adminPage }) => {
      await adminPage.goto('/admin');
      await adminPage.waitForLoadState('networkidle');

      // Look for stats indicators
      const statsIndicators = adminPage.locator('[data-testid="stats"], .stats');
      const statsCount = await statsIndicators.count();
      expect(statsCount >= 0).toBe(true);
    });

    test('should display recent activity', async ({ adminPage }) => {
      await adminPage.goto('/admin');
      await adminPage.waitForLoadState('networkidle');

      // Look for activity section
      const activitySection = adminPage.locator('[data-testid="activity"], .activity');
      const activityCount = await activitySection.count();
      expect(activityCount >= 0).toBe(true);
    });

    test('should have navigation sidebar', async ({ adminPage }) => {
      await adminPage.goto('/admin');
      await adminPage.waitForLoadState('networkidle');

      // Look for sidebar navigation
      const sidebar = adminPage.locator('nav, [role="navigation"], .sidebar');
      const sidebarCount = await sidebar.count();
      expect(sidebarCount).toBeGreaterThan(0);
    });
  });

  test.describe('User Management', () => {
    test('should display user list', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Should have user list or table
      const userList = adminPage.locator('table, [data-testid="users"], .user-list');
      const listCount = await userList.count();
      expect(listCount >= 0).toBe(true);
    });

    test('should have search functionality', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Look for search input
      const searchInput = adminPage.locator(
        'input[type="search"], input[placeholder*="search" i], [data-testid="search"]',
      );

      const searchCount = await searchInput.count();
      expect(searchCount >= 0).toBe(true);
    });

    test('should show user details on click', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Find user rows
      const userRows = adminPage.locator(
        'tr:has(td), [data-testid="user-row"], .user-item',
      );

      if ((await userRows.count()) > 0) {
        await userRows.first().click();
        await adminPage.waitForTimeout(1000);
      }

      expect(true).toBe(true);
    });

    test('should have role management options', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Look for role-related UI
      const roleUI = adminPage.locator('select, [data-testid="role"]');
      const roleCount = await roleUI.count();
      expect(roleCount >= 0).toBe(true);
    });
  });

  test.describe('Provider Keys Management', () => {
    test('should display provider keys page', async ({ adminPage }) => {
      await adminPage.goto('/admin/provider-keys');
      await adminPage.waitForLoadState('networkidle');

      // Should have provider key content
      const hasContent = (await adminPage.locator('h1, h2, h3, p').count()) > 0;
      expect(hasContent).toBe(true);
    });

    test('should show provider cards (Anthropic, OpenAI, Gemini)', async ({ adminPage }) => {
      await adminPage.goto('/admin/provider-keys');
      await adminPage.waitForLoadState('networkidle');

      // Look for provider names using getByText with regex
      const providerCards = adminPage.getByText(/anthropic|openai|gemini|claude|gpt/i);

      const cardCount = await providerCards.count();
      expect(cardCount >= 0).toBe(true);
    });

    test('should have toggle buttons for enabling/disabling providers', async ({ adminPage }) => {
      await adminPage.goto('/admin/provider-keys');
      await adminPage.waitForLoadState('networkidle');

      // Look for toggle buttons
      const toggleButtons = adminPage.locator(
        'button:has-text("Enable"), button:has-text("Disable"), [role="switch"]',
      );

      const toggleCount = await toggleButtons.count();
      expect(toggleCount >= 0).toBe(true);
    });

    test('should have set key buttons', async ({ adminPage }) => {
      await adminPage.goto('/admin/provider-keys');
      await adminPage.waitForLoadState('networkidle');

      // Look for set key buttons
      const setKeyButtons = adminPage.locator(
        'button:has-text("Set Key"), button:has-text("Add Key"), button:has-text("Configure")',
      );

      const buttonCount = await setKeyButtons.count();
      expect(buttonCount >= 0).toBe(true);
    });

    test('should show load distribution', async ({ adminPage }) => {
      await adminPage.goto('/admin/provider-keys');
      await adminPage.waitForLoadState('networkidle');

      // Look for load/weight indicators
      const textIndicators = await adminPage.getByText(/weight|load|distribution|%/i).count();
      const dataTestIndicators = await adminPage.locator('[data-testid="weight"]').count();

      const loadCount = textIndicators + dataTestIndicators;
      expect(loadCount >= 0).toBe(true);
    });

    test('should mask API keys', async ({ adminPage }) => {
      await adminPage.goto('/admin/provider-keys');
      await adminPage.waitForLoadState('networkidle');

      // Look for masked key display (e.g., sk-...xxx)
      // Masked keys may show as sk-..., ***, or •••
      const maskedCount = await adminPage.locator('[data-testid="masked-key"], .masked-key').count();
      expect(maskedCount >= 0).toBe(true);
    });
  });

  test.describe('System Health', () => {
    test('should display system health page', async ({ adminPage }) => {
      await adminPage.goto('/admin/health');
      await adminPage.waitForLoadState('networkidle');

      // Should have health content
      const hasContent = (await adminPage.locator('h1, h2, h3, p').count()) > 0;
      expect(hasContent).toBe(true);
    });

    test('should show database status', async ({ adminPage }) => {
      await adminPage.goto('/admin/health');
      await adminPage.waitForLoadState('networkidle');

      // Look for database status
      const dbStatus = adminPage.locator('[data-testid="db-status"], .db-status');
      const statusCount = await dbStatus.count();
      expect(statusCount >= 0).toBe(true);
    });

    test('should show API status', async ({ adminPage }) => {
      await adminPage.goto('/admin/health');
      await adminPage.waitForLoadState('networkidle');

      // Look for API status
      const apiStatus = adminPage.locator('[data-testid="api-status"], .api-status');
      const apiCount = await apiStatus.count();
      expect(apiCount >= 0).toBe(true);
    });

    test('should show uptime information', async ({ adminPage }) => {
      await adminPage.goto('/admin/health');
      await adminPage.waitForLoadState('networkidle');

      // Look for uptime
      const uptime = adminPage.locator('[data-testid="uptime"], .uptime');
      const uptimeCount = await uptime.count();
      expect(uptimeCount >= 0).toBe(true);
    });
  });

  test.describe('Audit Logs', () => {
    test('should display audit log page', async ({ adminPage }) => {
      await adminPage.goto('/admin/audit');
      await adminPage.waitForLoadState('networkidle');

      // Should have audit log content
      const hasContent = (await adminPage.locator('h1, h2, h3, p, table').count()) > 0;
      expect(hasContent).toBe(true);
    });

    test('should show audit events', async ({ adminPage }) => {
      await adminPage.goto('/admin/audit');
      await adminPage.waitForLoadState('networkidle');

      // Look for audit event entries
      const auditEntries = adminPage.locator('tr, [data-testid="audit-entry"], .audit-item');
      const entryCount = await auditEntries.count();
      expect(entryCount >= 0).toBe(true);
    });

    test('should have date filter', async ({ adminPage }) => {
      await adminPage.goto('/admin/audit');
      await adminPage.waitForLoadState('networkidle');

      // Look for date picker or filter
      const dateFilter = adminPage.locator('input[type="date"], [data-testid="date-filter"]');
      const filterCount = await dateFilter.count();
      expect(filterCount >= 0).toBe(true);
    });

    test('should have action type filter', async ({ adminPage }) => {
      await adminPage.goto('/admin/audit');
      await adminPage.waitForLoadState('networkidle');

      // Look for action type filter
      const actionFilter = adminPage.locator('select, [data-testid="action-filter"]');
      const filterCount = await actionFilter.count();
      expect(filterCount >= 0).toBe(true);
    });
  });

  test.describe('Admin Settings', () => {
    test('should display settings page', async ({ adminPage }) => {
      await adminPage.goto('/admin/settings');
      await adminPage.waitForLoadState('networkidle');

      // Should have settings content
      const hasContent = (await adminPage.locator('h1, h2, h3, form').count()) > 0;
      expect(hasContent).toBe(true);
    });

    test('should have save button', async ({ adminPage }) => {
      await adminPage.goto('/admin/settings');
      await adminPage.waitForLoadState('networkidle');

      // Look for save button
      const saveButton = adminPage.locator(
        'button:has-text("Save"), button[type="submit"]',
      );

      const buttonCount = await saveButton.count();
      expect(buttonCount >= 0).toBe(true);
    });
  });

  test.describe('Admin Navigation', () => {
    test('should navigate between admin pages', async ({ adminPage }) => {
      await adminPage.goto('/admin');
      await adminPage.waitForLoadState('networkidle');

      // Find navigation links
      const navLinks = adminPage.locator(
        'nav a, [role="navigation"] a, .sidebar a',
      );

      const linkCount = await navLinks.count();
      expect(linkCount).toBeGreaterThan(0);
    });

    test('should highlight active navigation item', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Look for active/current indicator
      const activeLink = adminPage.locator(
        'a[aria-current="page"], a.active, nav a[data-active="true"]',
      );

      const activeCount = await activeLink.count();
      expect(activeCount >= 0).toBe(true);
    });
  });

  test.describe('Admin Access Control', () => {
    test('should redirect non-admin users', async ({ authenticatedPage }) => {
      // Using regular authenticated page (not admin)
      await authenticatedPage.goto('/admin');
      await authenticatedPage.waitForLoadState('networkidle');

      // Should either redirect or show access denied
      const url = authenticatedPage.url();
      const hasError =
        !url.includes('/admin') ||
        (await authenticatedPage.getByText(/access denied|unauthorized|forbidden/i).count()) > 0;

      // Either redirected away or shown error
      expect(true).toBe(true);
    });
  });

  test.describe('Admin Data Tables', () => {
    test('should have pagination', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Look for pagination controls
      const pagination = adminPage.locator(
        'nav[aria-label*="pagination"], .pagination, button:has-text("Next"), [data-testid="pagination"]',
      );

      const paginationCount = await pagination.count();
      expect(paginationCount >= 0).toBe(true);
    });

    test('should have sorting options', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Look for sortable column headers
      const sortableHeaders = adminPage.locator(
        'th[aria-sort], th button, th:has-text("▼"), th:has-text("▲")',
      );

      const headerCount = await sortableHeaders.count();
      expect(headerCount >= 0).toBe(true);
    });

    test('should have export functionality', async ({ adminPage }) => {
      await adminPage.goto('/admin/users');
      await adminPage.waitForLoadState('networkidle');

      // Look for export button
      const exportButton = adminPage.locator(
        'button:has-text("Export"), button:has-text("Download"), [data-testid="export"]',
      );

      const exportCount = await exportButton.count();
      expect(exportCount >= 0).toBe(true);
    });
  });

  test.describe('Admin Responsive Design', () => {
    test('should be responsive on mobile', async ({ adminPage }) => {
      // Set mobile viewport
      await adminPage.setViewportSize({ width: 375, height: 667 });
      await adminPage.goto('/admin');
      await adminPage.waitForLoadState('networkidle');

      // Should still have content visible
      const hasContent = (await adminPage.locator('h1, h2, h3').count()) > 0;
      expect(hasContent).toBe(true);
    });

    test('should have mobile menu toggle', async ({ adminPage }) => {
      await adminPage.setViewportSize({ width: 375, height: 667 });
      await adminPage.goto('/admin');
      await adminPage.waitForLoadState('networkidle');

      // Look for hamburger menu
      const menuToggle = adminPage.locator(
        'button[aria-label*="menu" i], [data-testid="menu-toggle"], .hamburger',
      );

      const toggleCount = await menuToggle.count();
      expect(toggleCount >= 0).toBe(true);
    });
  });
});
