// The cookie is only a routing hint. Only the API verifies the bearer token.
export function clearWorkerSession() {
  document.cookie = 'workerToken=; Path=/; Max-Age=0; SameSite=Lax';
  try {
    localStorage.removeItem('workerToken');
    localStorage.removeItem('worker');
  } catch {
    // Storage may be disabled. The route must still be accessible.
  }
}

export function saveWorkerSession({ token, data, expiresAt }) {
  if (!token || !data?.worker) throw new Error('Incomplete login response. Please try again.');
  // Older API versions did not return expiresAt. Use a session cookie in that case.
  const expiry = expiresAt ? '; Expires=' + new Date(expiresAt * 1000).toUTCString() : '';
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  try {
    localStorage.setItem('worker', JSON.stringify(data.worker));
    localStorage.setItem('workerToken', token);
    document.cookie = 'workerToken=present; Path=/; SameSite=Lax' + expiry + secure;
    if (!document.cookie.split('; ').includes('workerToken=present')) throw new Error();
  } catch {
    clearWorkerSession();
    throw new Error('Enable cookies and site storage to sign in.');
  }
}

export function recoverWorkerSession(sentToken) {
  try {
    // A late response from an older tab must not sign out a newer session.
    if (localStorage.getItem('workerToken') !== sentToken) return;
  } catch {
    // Continue to login if site storage has become unavailable.
  }
  clearWorkerSession();
  window.location.replace('/worker/login?expired=1');
}
