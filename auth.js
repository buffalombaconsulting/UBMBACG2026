// Client-side login gate for the Proprietary Consulting Tools page.
//
// IMPORTANT: this repository is public. Anyone can read these password
// hashes and the protected page's own source, so this is a convenience
// gate (keeps casual visitors out, requires a password to proceed), not
// real access control. Do not store anything here you wouldn't want
// visible to anyone who can view the page source or git history.

const USERS = {
  admin: { label: 'Admin', hash: '5af3f2252288f23115c6b7c5bead1cbe82f95a082a55c4d120464202b440c913' },
  consultant: { label: 'Consultant', hash: '666a616acabe12e31186341dc18c218338f2a51020cdf4af0a139121ec76d104' },
};

const SESSION_KEY = 'ubmbacg_auth_user';

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function tryLogin(userId, password) {
  const user = USERS[userId];
  if (!user) return false;
  const hash = await sha256Hex(`${userId}:${password}`);
  return hash === user.hash;
}

function getSessionUser() {
  const id = sessionStorage.getItem(SESSION_KEY);
  return id && USERS[id] ? id : null;
}

function requireAuth(redirectTo = 'login.html') {
  if (!getSessionUser()) {
    window.location.replace(redirectTo);
    return null;
  }
  return getSessionUser();
}

function logout(redirectTo = 'login.html') {
  sessionStorage.removeItem(SESSION_KEY);
  window.location.replace(redirectTo);
}

const loginForm = document.getElementById('login-form');
if (loginForm) {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const userId = document.getElementById('login-user').value;
    const password = document.getElementById('login-pass').value;
    const errorEl = document.getElementById('login-error');
    errorEl.textContent = '';

    const ok = await tryLogin(userId, password);
    if (ok) {
      sessionStorage.setItem(SESSION_KEY, userId);
      window.location.href = 'proprietary-tools.html';
    } else {
      errorEl.textContent = 'Incorrect user ID or password.';
    }
  });
}
