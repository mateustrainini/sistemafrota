const profileForm = document.getElementById('profile-form');
const profileError = document.getElementById('profile-error');
const profileStatus = document.getElementById('profile-status');
const profileSubmit = document.getElementById('profile-submit');
const passwordForm = document.getElementById('password-form');
const passwordError = document.getElementById('password-error');
const passwordStatus = document.getElementById('password-status');
const passwordSubmit = document.getElementById('password-submit');

function setMessage(element, message) {
  element.textContent = message;
  element.classList.remove('d-none');
}

function clearMessage(element) {
  element.textContent = '';
  element.classList.add('d-none');
}

async function loadProfile() {
  clearMessage(profileError);
  const profile = await Frota.api('/api/perfil');
  profileForm.elements.nome.value = profile.nome || '';
  profileForm.elements.email.value = profile.email || '';
  profileForm.elements.cpf.value = profile.cpf || '';
  profileForm.elements.telefone.value = profile.telefone || '';
  profileForm.elements.cnh.value = profile.cnh || '';
  profileForm.elements.categoria.value = profile.categoria || '';
  profileForm.elements.validade_cnh.value = profile.validade_cnh
    ? profile.validade_cnh.slice(0, 10)
    : '';
  profileSubmit.disabled = false;
}

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage(profileError);
  clearMessage(profileStatus);
  profileSubmit.disabled = true;

  const data = {
    nome: profileForm.elements.nome.value,
    telefone: profileForm.elements.telefone.value,
    cnh: profileForm.elements.cnh.value,
    categoria: profileForm.elements.categoria.value,
    validade_cnh: profileForm.elements.validade_cnh.value || null
  };

  try {
    const profile = await Frota.api('/api/perfil', {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    profileForm.elements.nome.value = profile.nome || '';
    profileForm.elements.telefone.value = profile.telefone || '';
    profileForm.elements.cnh.value = profile.cnh || '';
    profileForm.elements.categoria.value = profile.categoria || '';
    profileForm.elements.validade_cnh.value = profile.validade_cnh
      ? profile.validade_cnh.slice(0, 10)
      : '';
    setMessage(profileStatus, 'Seus dados foram salvos.');
  } catch (error) {
    setMessage(profileError, error.message);
  } finally {
    profileSubmit.disabled = false;
  }
});

passwordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage(passwordError);
  clearMessage(passwordStatus);

  const currentPassword = passwordForm.elements.senha_atual.value;
  const newPassword = passwordForm.elements.nova_senha.value;
  const confirmation = passwordForm.elements.confirmar_senha.value;
  if (newPassword !== confirmation) {
    setMessage(passwordError, 'A confirmação não corresponde à nova senha.');
    return;
  }
  if (newPassword === currentPassword) {
    setMessage(passwordError, 'A nova senha precisa ser diferente da senha atual.');
    return;
  }

  passwordSubmit.disabled = true;
  try {
    await Frota.api('/api/perfil/senha', {
      method: 'PUT',
      body: JSON.stringify({
        senha_atual: currentPassword,
        nova_senha: newPassword
      })
    });
    passwordForm.reset();
    setMessage(passwordStatus, 'Senha alterada.');
  } catch (error) {
    setMessage(passwordError, error.message);
  } finally {
    passwordSubmit.disabled = false;
  }
});

Frota.requireAuth(200)
  .then(async () => {
    try {
      await loadProfile();
    } catch (error) {
      setMessage(profileError, error.message);
    }
    document.body.classList.remove('driver-is-loading');
  })
  .catch((error) => {
    setMessage(profileError, error.message);
  });
