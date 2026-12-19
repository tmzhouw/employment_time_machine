import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    ALLOWED_REDIRECT_PATHS,
    resolvePostLoginRedirect,
    sanitizeRedirectTarget,
} from '../lib/login-redirect';

function collectAppPageRoutes(dir: string, baseDir = dir): string[] {
    const routes: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            routes.push(...collectAppPageRoutes(full, baseDir));
        } else if (/^page\.(tsx|ts|jsx|js)$/.test(entry.name)) {
            const rel = path.relative(baseDir, dir);
            const route = rel ? `/${rel.split(path.sep).join('/')}` : '/';
            routes.push(route);
        }
    }
    return routes.sort();
}

let passed = 0;
function test(name: string, fn: () => void) {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
}

// 1. 白名单与 app/**/page.tsx 真实路由严格一致（不含 /login、不含已下线 /report/dean）
test('ALLOWED_REDIRECT_PATHS matches actual app/**/page.tsx routes (excluding /login)', () => {
    const appDir = path.join(process.cwd(), 'app');
    const actualRoutes = collectAppPageRoutes(appDir).filter((r) => r !== '/login');
    const whitelistRoutes = Array.from(ALLOWED_REDIRECT_PATHS).sort();
    assert.deepEqual(whitelistRoutes, actualRoutes);
    assert.equal(ALLOWED_REDIRECT_PATHS.has('/login'), false);
    assert.equal(ALLOWED_REDIRECT_PATHS.has('/report/dean'), false);
});

// 2. 验收标准 1：不存在路径与已下线路径回退到角色默认首页
test('Rejects non-existent, retired, API, and /login paths', () => {
    const invalidTargets = [
        null,
        undefined,
        '',
        '   ',
        '/l',
        '/abc',
        '/report/dean',
        '/report/dean?tab=1',
        '/admin/not-a-page',
        '/analysis/unknown',
        '/portal/unknown',
        '/login',
        '/login?redirect=%2Fadmin%2Fgraduates',
        '/api/health',
        '/api/admin/graduates',
        '/admin/../l',
        '/admin/graduates//',
    ];
    for (const target of invalidTargets) {
        assert.equal(sanitizeRedirectTarget(target), null, `Expected null for ${String(target)}`);
        assert.equal(resolvePostLoginRedirect(target, 'SUPER_ADMIN'), '/');
        assert.equal(resolvePostLoginRedirect(target, 'TOWN_ADMIN'), '/');
        assert.equal(resolvePostLoginRedirect(target, 'GOV_VIEWER'), '/');
        assert.equal(resolvePostLoginRedirect(target, 'ENTERPRISE'), '/portal');
    }
});

// 3. 验收标准 2：合法受保护路由与合法 query 参数保留
test('Allows valid internal routes and preserves query params', () => {
    assert.equal(sanitizeRedirectTarget('/admin/graduates'), '/admin/graduates');
    assert.equal(
        sanitizeRedirectTarget('/admin/graduates?tab=records&q=test'),
        '/admin/graduates?tab=records&q=test'
    );
    assert.equal(
        sanitizeRedirectTarget('/admin/graduates/?tab=export'),
        '/admin/graduates?tab=export'
    );
    assert.equal(sanitizeRedirectTarget('/analysis/trends?month=2026-11'), '/analysis/trends?month=2026-11');
    assert.equal(sanitizeRedirectTarget('/report?period=2026-11'), '/report?period=2026-11');
    assert.equal(sanitizeRedirectTarget('/?month=2026-11'), '/?month=2026-11');
    assert.equal(sanitizeRedirectTarget('/portal?month=2026-11'), '/portal?month=2026-11');

    assert.equal(resolvePostLoginRedirect('/admin/graduates', 'SUPER_ADMIN'), '/admin/graduates');
    assert.equal(resolvePostLoginRedirect('/admin/graduates', 'TOWN_ADMIN'), '/admin/graduates');
    assert.equal(
        resolvePostLoginRedirect('/analysis/trends?month=2026-11', 'GOV_VIEWER'),
        '/analysis/trends?month=2026-11'
    );
    assert.equal(resolvePostLoginRedirect('/portal/profile', 'GOV_VIEWER'), '/portal/profile');
    assert.equal(resolvePostLoginRedirect('/portal/profile', 'ENTERPRISE'), '/portal/profile');
    assert.equal(resolvePostLoginRedirect('/portal?month=2026-11', 'ENTERPRISE'), '/portal?month=2026-11');
});

// 4. 验收标准 3：拦截外部链接与开放重定向载荷
test('Blocks external URLs and open-redirect payloads', () => {
    const maliciousTargets = [
        '//evil.com',
        '//evil.com/admin/graduates',
        '///evil.com',
        'https://evil.com',
        'https://evil.com/admin/graduates',
        'http://evil.com',
        '/\\evil.com',
        'javascript:alert(1)',
        '/admin/graduates\r\nLocation: https://evil.com',
    ];
    for (const target of maliciousTargets) {
        assert.equal(sanitizeRedirectTarget(target), null, `Expected null for ${target}`);
        assert.equal(resolvePostLoginRedirect(target, 'SUPER_ADMIN'), '/');
        assert.equal(resolvePostLoginRedirect(target, 'ENTERPRISE'), '/portal');
    }
});

// 5. 保留既有角色权限边界
test('Preserves existing role permission boundaries', () => {
    assert.equal(resolvePostLoginRedirect('/admin/graduates', 'GOV_VIEWER'), '/');
    assert.equal(resolvePostLoginRedirect('/admin', 'GOV_VIEWER'), '/');
    assert.equal(resolvePostLoginRedirect('/portal', 'GOV_VIEWER'), '/');
    assert.equal(resolvePostLoginRedirect('/portal?tab=1', 'GOV_VIEWER'), '/');

    assert.equal(resolvePostLoginRedirect('/admin/graduates', 'ENTERPRISE'), '/portal');
    assert.equal(resolvePostLoginRedirect('/analysis', 'ENTERPRISE'), '/portal');
    assert.equal(resolvePostLoginRedirect('/report', 'ENTERPRISE'), '/portal');
    assert.equal(resolvePostLoginRedirect('/', 'ENTERPRISE'), '/portal');

    assert.equal(resolvePostLoginRedirect('/portal', 'SUPER_ADMIN'), '/');
    assert.equal(resolvePostLoginRedirect('/portal?tab=1', 'SUPER_ADMIN'), '/');
    assert.equal(resolvePostLoginRedirect('/portal/profile', 'SUPER_ADMIN'), '/portal/profile');
});

console.log(`\nAll ${passed} login redirect test suites passed.`);
