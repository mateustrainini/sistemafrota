const loginToken = localStorage.getItem(Frota.tokenKey) || null;
if (loginToken) {
  api('/api/auth/me')
    .then(() => window.location.replace('/dashboard.html'))
    .catch(() => localStorage.removeItem(Frota.tokenKey));
}

function showLoginError(message) {
  const alert = document.getElementById('login-error');
  alert.textContent = message;
  alert.classList.remove('d-none');
}

const form = document.getElementById('login-form')

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const button = event.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;

  document.getElementById('login-error').classList.add('d-none');
  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ 
        email: document.getElementById('login-email').value.trim(), 
        password: document.getElementById('login-password').value 
      })
    });
    localStorage.setItem(Frota.tokenKey, result.access_token);
    window.location.assign('/dashboard.html');
  } catch (error) { showLoginError(error.message); }
  finally { button.disabled = false; }
});
