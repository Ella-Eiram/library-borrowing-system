// Database access for the users table. Every function is async and uses ? placeholders
// (parameterized queries), so user input can never change the SQL itself.
const PUBLIC_COLUMNS = 'id, name, email, role, id_number AS idNumber, created_at AS createdAt';

export async function findUserByEmail(db, email) {
  return db.get('SELECT * FROM users WHERE email = ?', email);
}

export async function findUserById(db, id) {
  return db.get(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, id);
}

export async function listUsers(db, { role, q } = {}) {
  const where = [];
  const params = [];
  if (role) {
    where.push('role = ?');
    params.push(role);
  }
  if (q) {
    where.push('(name LIKE ? OR email LIKE ? OR id_number LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const sql = `SELECT ${PUBLIC_COLUMNS},
      (SELECT COUNT(*) FROM loans l WHERE l.user_id = users.id AND l.returned_at IS NULL) AS activeLoans
    FROM users ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY role, name`;
  return db.all(sql, params);
}

export async function insertUser(db, { name, email, passwordHash, role, idNumber }) {
  const result = await db.run(
    'INSERT INTO users (name, email, password_hash, role, id_number) VALUES (?, ?, ?, ?, ?)',
    name, email, passwordHash, role, idNumber ?? null,
  );
  return findUserById(db, result.lastID);
}

export async function updateUser(db, id, fields) {
  const map = { name: 'name', email: 'email', role: 'role', idNumber: 'id_number', passwordHash: 'password_hash' };
  const entries = Object.entries(fields).filter(([key]) => key in map);
  if (!entries.length) return findUserById(db, id);
  const sets = entries.map(([key]) => `${map[key]} = ?`).join(', ');
  await db.run(`UPDATE users SET ${sets} WHERE id = ?`, ...entries.map(([, v]) => v), id);
  return findUserById(db, id);
}

export async function deleteUser(db, id) {
  const result = await db.run('DELETE FROM users WHERE id = ?', id);
  return result.changes > 0;
}

export async function countUsersByRole(db) {
  return db.all('SELECT role, COUNT(*) AS count FROM users GROUP BY role');
}
