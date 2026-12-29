import { bookingSlug } from './booking.mjs';
import { recoverWorkerSession } from './workerSession.mjs';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ||
  (process.env.NODE_ENV === 'development' ? 'http://localhost:4000/api/v1' : '');

async function fetchWrapper(endpoint, options = {}) {
  if (!BASE_URL) throw new Error('API address is missing. Contact your administrator.');
  const url = `${BASE_URL}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();

  const path = endpoint.split('?')[0].replace(/\/+$/, '') || '/';
  try {
    const headers = {
      ...(options.headers || {}),
    };

    let token = null;
    let workerRequest = false;

    if (typeof window !== 'undefined' && !['/workers/login', '/admin/login'].includes(path)) {
      const slug = bookingSlug(window.location.pathname);
      if (slug) headers['X-Booking-Branch'] = slug;
      const adminToken = localStorage.getItem('adminToken');
      const workerToken = localStorage.getItem('workerToken');
      const operationalManagerToken = localStorage.getItem(
        'operationalManagerToken'
      );
      const isOperationsPage =
        window.location.pathname === '/operations' ||
        window.location.pathname.startsWith('/operations/');

      // =========================================
      // 1. Public endpoints
      // =========================================

      // Customers can check business hours without login.
      // Business settings modifications require Admin authentication.
      if (path === '/business-settings') {
        token = method === 'GET' ? null : adminToken;
        if (/^\/worker(?:\/|$)/.test(window.location.pathname)) token = workerToken;

        // =========================================
        // 2. Worker endpoints
        // =========================================

      } else if (
        path === '/worker' ||
        path.startsWith('/worker/')
      ) {
        workerRequest = true;
        token = workerToken;

        // =========================================
        // 3. Admin endpoints
        // =========================================

      } else if (
        path === '/admin' ||
        path.startsWith('/admin/') ||
        path === '/workers' ||
        path.startsWith('/workers/') ||
        path === '/payment-settings' ||
        path.startsWith('/payment-settings/')
      ) {
        token = adminToken;

        // =========================================
        // 4. Attendance endpoints
        // =========================================

      } else if (
        path === '/attendance/admin' ||
        path.startsWith('/attendance/admin/')
      ) {
        token = adminToken;

      } else if (path === '/attendance') {
        // GET attendance listing can be used by Admin.
        // Other attendance operations belong to the Worker.
        token = method === 'GET' ? adminToken : workerToken;

      } else if (path.startsWith('/attendance/')) {
        workerRequest = true;
        token = workerToken;

        // =========================================
        // 5. Operational Manager endpoints
        // =========================================

      } else if (
        path === '/operations/dashboard' ||
        /^\/operations\/orders\/[^/]+\/cancellation-request\/approve$/.test(path)
      ) {
        token = isOperationsPage ? operationalManagerToken : adminToken;

      } else if (
        path === '/operations' ||
        path.startsWith('/operations/')
      ) {
        token = operationalManagerToken;

        // =========================================
        // 6. Order endpoints
        // =========================================

      } else if (
        path === '/Orders' ||
        path.startsWith('/Orders/')
      ) {
        // Choose a token based on the specific order operation.
        //
        // Order history is restricted to Admin and
        // Operational Manager in the current backend routes.
        if (/^\/Orders\/[^/]+\/cancellation-request$/.test(path)) {
          token = null;
        } else if (path === '/Orders/history') {
          token = isOperationsPage ? operationalManagerToken : adminToken;

          // Waiting orders and work operations require a Worker
          // who has checked in.
        } else if (
          path === '/Orders/waiting' ||
          path === '/Orders/my-active-wash' ||
          /^\/Orders\/[^/]+\/(start|finish)$/.test(path)
        ) {
          workerRequest = true;
          token = workerToken;

          // Payment and order review operations are generally
          // Admin/Operational Manager operations.
        } else if (
          /\/payment\/(approve|reject)$/.test(path)
        ) {
          token = adminToken || operationalManagerToken;

        } else if (
          /\/(confirm-payment|cancel|remove)$/.test(path)
        ) {
          token = operationalManagerToken;

        } else {
          // Preserve compatibility with existing order calls.
          token =
            adminToken ||
            operationalManagerToken ||
            workerToken;
        }

        // =========================================
        // 7. Other endpoints
        // =========================================

      } else {
        // Keep existing fallback behavior for endpoints
        // whose role requirements have not been mapped yet.
        token = adminToken || workerToken;
      }

      // The branch belongs to this tab and role, never to the public booking flow.
      const staff = isOperationsPage ? 'operations'
        : /^\/admin(?:\/|$)/.test(window.location.pathname) ? 'admin' : null;
      if (staff && !workerRequest) {
        token = isOperationsPage ? operationalManagerToken : adminToken;
        const branch = window.sessionStorage?.getItem(staff + 'Branch');
        if (branch && path !== '/branches') headers['X-Branch-Id'] = branch;
      }
    }

    // Avoid accidentally sending a stale Authorization header
    // when the current request is public or has no matching token.
    delete headers.Authorization;

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      ...options,
      method,
      headers,
    });

    if (workerRequest && (response.status === 401 ||
        (path === '/attendance/me' && response.status === 403))) {
      recoverWorkerSession(token);
    }

    const data = await response.json().catch(error => {
      if (options.signal?.aborted) throw error;
      return {};
    });

    if (!response.ok) {
      const error = new Error(
        data.message ||
        data.error ||
        `HTTP error! status: ${response.status}`
      );

      error.status = response.status;
      error.data = data;

      throw error;
    }

    return data;
  } catch (error) {
    if (error.name === 'SecurityError' && path === '/attendance/me') {
      recoverWorkerSession(null);
    }
    throw error;
  }
}

export const api = {
  get: (endpoint, { signal, cache } = {}) =>
    fetchWrapper(endpoint, {
      method: 'GET',
      signal,
      cache,
    }),

  post: (endpoint, body, signal) => {
    const isFormData =
      typeof FormData !== 'undefined' &&
      body instanceof FormData;

    return fetchWrapper(endpoint, {
      method: 'POST',
      signal,
      headers: isFormData
        ? {}
        : {
          'Content-Type': 'application/json',
        },
      body: isFormData
        ? body
        : JSON.stringify(body),
    });
  },

  patch: (endpoint, body) => {
    const isFormData =
      typeof FormData !== 'undefined' &&
      body instanceof FormData;

    return fetchWrapper(endpoint, {
      method: 'PATCH',
      headers: isFormData
        ? {}
        : {
          'Content-Type': 'application/json',
        },
      body: isFormData
        ? body
        : JSON.stringify(body),
    });
  },

  delete: (endpoint) =>
    fetchWrapper(endpoint, {
      method: 'DELETE',
    }),
};
