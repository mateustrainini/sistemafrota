const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.DRIVER_DEFAULT_PASSWORD = 'test-default-password';

const { db } = require('../backend/clients');
const authClient = { auth: { admin: db.auth.admin } };
const drivers = require('../backend/routes/drivers');

const userId = 'c0a80101-0000-4000-8000-000000000001';
const validDriver = {
  nome: 'Motorista de teste',
  email: 'motorista@example.com',
  cpf: '52998224725',
  cnh: '',
  categoria: '',
  telefone: '',
  validade_cnh: null
};

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('create uses the configured default password and updates the trigger-created profile', async (t) => {
  const originalCreateUser = authClient.auth.admin.createUser;
  const originalFrom = db.from;
  t.after(() => {
    authClient.auth.admin.createUser = originalCreateUser;
    db.from = originalFrom;
  });

  let authInput;
  let table;
  let savedPayload;
  let profileId;
  authClient.auth.admin.createUser = async (input) => {
    authInput = input;
    return { data: { user: { id: userId } }, error: null };
  };
  db.from = (name) => {
    table = name;
    return {
      update(payload) {
        savedPayload = payload;
        return this;
      },
      eq(column, value) {
        if (column === 'id') profileId = value;
        return this;
      },
      select() {
        return this;
      },
      single: async () => ({ data: { id: userId, ...savedPayload }, error: null })
    };
  };

  const res = response();
  await drivers.create({ body: { ...validDriver, password: 'ignored-request-password' } }, res);

  assert.equal(table, 'perfis');
  assert.equal(authInput.email, validDriver.email);
  assert.equal(authInput.password, process.env.DRIVER_DEFAULT_PASSWORD);
  assert.equal(authInput.email_confirm, true);
  assert.equal(profileId, userId);
  assert.equal(savedPayload.tipo, 200);
  assert.equal(savedPayload.email, validDriver.email);
  assert.equal(Object.hasOwn(savedPayload, 'password'), false);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id, userId);
});

test('create removes the newly-created Auth user if saving the profile fails', async (t) => {
  const originalCreateUser = authClient.auth.admin.createUser;
  const originalDeleteUser = authClient.auth.admin.deleteUser;
  const originalFrom = db.from;
  t.after(() => {
    authClient.auth.admin.createUser = originalCreateUser;
    authClient.auth.admin.deleteUser = originalDeleteUser;
    db.from = originalFrom;
  });

  let deletedId;
  authClient.auth.admin.createUser = async () => ({
    data: { user: { id: userId } },
    error: null
  });
  authClient.auth.admin.deleteUser = async (id) => {
    deletedId = id;
    return { error: null };
  };
  db.from = () => ({
    update() { return this; },
    eq() { return this; },
    select() { return this; },
    single: async () => ({ data: null, error: { message: 'profile write failed', code: 'test_error' } })
  });

  await assert.rejects(() => drivers.create({ body: validDriver }, response()), /profile write failed/);
  assert.equal(deletedId, userId);
});

test('create rejects missing default password before creating an Auth user', async (t) => {
  const originalCreateUser = authClient.auth.admin.createUser;
  const originalPassword = process.env.DRIVER_DEFAULT_PASSWORD;
  t.after(() => {
    authClient.auth.admin.createUser = originalCreateUser;
    process.env.DRIVER_DEFAULT_PASSWORD = originalPassword;
  });

  let called = false;
  authClient.auth.admin.createUser = async () => {
    called = true;
    return { data: { user: { id: userId } }, error: null };
  };
  delete process.env.DRIVER_DEFAULT_PASSWORD;

  await assert.rejects(
    () => drivers.create({ body: validDriver }, response()),
    (error) => error.status === 500
  );
  assert.equal(called, false);
});

test('update synchronizes the Auth email and only updates a driver profile', async (t) => {
  const originalGetUserById = authClient.auth.admin.getUserById;
  const originalUpdateUserById = authClient.auth.admin.updateUserById;
  const originalFrom = db.from;
  t.after(() => {
    authClient.auth.admin.getUserById = originalGetUserById;
    authClient.auth.admin.updateUserById = originalUpdateUserById;
    db.from = originalFrom;
  });

  const profileUpdates = [];
  const authUpdates = [];
  authClient.auth.admin.getUserById = async () => ({
    data: { user: { email: 'old@example.com' } },
    error: null
  });
  authClient.auth.admin.updateUserById = async (id, changes) => {
    authUpdates.push({ id, changes });
    return { error: null };
  };
  db.from = () => {
    let updatePayload;
    let id;
    let type;
    const query = {
      select() { return this; },
      update(payload) {
        updatePayload = payload;
        return this;
      },
      eq(column, value) {
        if (column === 'id') id = value;
        if (column === 'tipo') type = value;
        return this;
      },
      maybeSingle: async () => ({ data: { id }, error: null }),
      single: async () => {
        profileUpdates.push({ id, type, updatePayload });
        return { data: { id, ...updatePayload }, error: null };
      }
    };
    return query;
  };

  const res = response();
  await drivers.update({
    params: { id: userId },
    body: { ...validDriver, email: 'new@example.com', password: undefined, ativo: true }
  }, res);

  assert.deepEqual(authUpdates, [{
    id: userId,
    changes: { email: 'new@example.com', email_confirm: true }
  }]);
  assert.deepEqual(profileUpdates.map(({ id, type }) => ({ id, type })), [
    { id: userId, type: 200 }
  ]);
  assert.equal(profileUpdates[0].updatePayload.email, 'new@example.com');
  assert.equal(res.body.id, userId);
});

test('remove deletes the associated Auth user rather than only deleting the profile', async (t) => {
  const originalDeleteUser = authClient.auth.admin.deleteUser;
  const originalFrom = db.from;
  t.after(() => {
    authClient.auth.admin.deleteUser = originalDeleteUser;
    db.from = originalFrom;
  });

  let deletedId;
  let profileType;
  authClient.auth.admin.deleteUser = async (id) => {
    deletedId = id;
    return { error: null };
  };
  db.from = () => ({
    select() { return this; },
    eq(column, value) {
      if (column === 'tipo') profileType = value;
      return this;
    },
    maybeSingle: async () => ({ data: { id: userId }, error: null })
  });

  const res = response();
  res.end = () => { res.ended = true; };
  await drivers.remove({ params: { id: userId } }, res);

  assert.equal(profileType, 200);
  assert.equal(deletedId, userId);
  assert.equal(res.statusCode, 204);
  assert.equal(res.ended, true);
});
