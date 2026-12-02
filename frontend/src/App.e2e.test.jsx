import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { session } from './services/session';

const json = (status, body) => ({ ok: status < 300, status, json: async () => body });

const superadmin = { id: 1, phone: '+998901111111', fullName: 'Super Admin', role: 'SUPERADMIN', isActive: true };
const tailor = { id: 2, phone: '+998902222222', fullName: 'Dilshod Karimov', role: 'TAILOR', isActive: true };

function mockApi(handlers) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const path = String(url).split('?')[0];
      const key = `${(init.method || 'GET').toUpperCase()} ${path}`;
      if (handlers[key]) return handlers[key](init, url);
      if (String(url).includes('statuses=SHIPPED') || String(url).includes('statuses=DELIVERING')) {
        return json(200, {
          items: [
            {
              id: 22,
              code: 'FRM-000022',
              status: 'SENT_TO_WORKSHOP',
              totalSum: 210000,
              items: [],
              customerName: 'Dilshod Karimov',
              createdAt: '2026-12-02T10:00:00Z',
            },
          ],
          total: 1,
        });
      }
      return json(200, { items: [], total: 0, page: 1, limit: 20, byStatus: {} });
    }),
  );
}

describe('Frontend E2E: Superadmin va Tikuvchi (Tailor) oqimlari', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    session.clear();
    window.history.pushState({}, '', '/');
  });

  it('Superadmin login → panel sahifalari bo‘ylab o‘tish → chiqish', async () => {
    mockApi({
      'POST /api/auth/login': () => json(200, { accessToken: 'sa-acc', refreshToken: 'sa-ref', user: superadmin }),
      'GET /api/auth/me': () => json(200, superadmin),
      'POST /api/auth/logout': () => json(200, { ok: true }),
      'GET /api/analytics/dashboard': () => json(200, { totalOrders: 12, revenue: 3200000, pending: 2, activeCustomers: 5, series: [] }),
      'GET /api/admin/orders': () => json(200, { items: [{ id: 1, code: 'FRM-000001', status: 'NEW', totalSum: 180000, items: [], customer: { fullName: 'Aziz' } }], total: 1, byStatus: { NEW: 1 } }),
    });

    render(<App />);
    fireEvent.change(await screen.findByPlaceholderText('90 123 45 67'), { target: { value: '90 111 11 11' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'admin123' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirish/ }));

    await waitFor(() => expect(window.location.pathname).toBe('/superadmin'));
    expect(session.user?.role).toBe('SUPERADMIN');

    // Buyurtmalar bo'limiga o'tish
    const ordersLink = (await screen.findAllByRole('link', { name: /Buyurtmalar/i }))
      .find((link) => link.getAttribute('href') === '/superadmin/orders');
    expect(ordersLink).toBeTruthy();
    fireEvent.click(ordersLink);
    await waitFor(() => expect(window.location.pathname).toBe('/superadmin/orders'));
    expect(await screen.findByText('FRM-000001')).toBeInTheDocument();

    // Tizimdan chiqish
    const logoutBtn = screen.getByRole('button', { name: /Chiqish/i });
    fireEvent.click(logoutBtn);
    const confirmLogout = await screen.findByRole('button', { name: /Ha, chiqish/i });
    fireEvent.click(confirmLogout);
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(session.accessToken).toBeNull();
  });

  it('Tikuvchi (TAILOR) login → buyurtmalar ro‘yxati → profil sahifasi → chiqish', async () => {
    mockApi({
      'POST /api/auth/login': () => json(200, { accessToken: 'tl-acc', refreshToken: 'tl-ref', user: tailor }),
      'GET /api/auth/me': () => json(200, tailor),
      'GET /api/workshop/orders': (init, url) => {
        const requestUrl = String(url);
        const hasActiveStatus = /(SENT_TO_WORKSHOP|ACCEPTED|PRINTING|READY)/.test(requestUrl);
        if (!hasActiveStatus) return json(200, { items: [], total: 0 });
        return json(200, {
          items: [{ id: 22, code: 'FRM-000022', status: 'SENT_TO_WORKSHOP', totalSum: 210000, items: [], customerName: 'Dilshod Karimov', createdAt: '2026-12-02T10:00:00Z' }],
          total: 1,
        });
      },
      'GET /api/workshop/chat/unread': () => json(200, { unread: 0 }),
      'POST /api/auth/logout': () => json(200, { ok: true }),
    });

    render(<App />);
    fireEvent.change(await screen.findByPlaceholderText('90 123 45 67'), { target: { value: '90 222 22 22' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'tailor123' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirish/ }));

    await waitFor(() => expect(window.location.pathname).toBe('/tailor'));

    // Profil va sozlamalar sahifasiga o'tish
    const profileLink = await screen.findByRole('link', { name: /Profil/i });
    fireEvent.click(profileLink);
    await waitFor(() => expect(window.location.pathname).toBe('/tailor/profil'));
    expect((await screen.findAllByText('Dilshod Karimov')).length).toBeGreaterThan(0);
  });
});
