async function proteger(...tipos) {
  const res = await api('/auth/me', { // use o mesmo caminho da sua rota /auth/me
    headers: { Authorization: `Bearer ${sessionStorage.getItem('token')}` }
  });
  if (!res.ok) return location.replace('/login.html');

  const user = await res.json();
  if (!tipos.includes(user.tipo)) {
    return location.replace(user.tipo === 100 ? 'dashboard.html' : '/motorista/painel.html');
  }

  document.body.hidden = false;
  return user;
}