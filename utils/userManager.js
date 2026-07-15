const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');

function initUsers() {
  const dir = path.dirname(USERS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify([]), 'utf8');
  }
  
  // Create default admin user if database is completely empty
  // We do this by modifying the file directly to avoid recursion with registerUser/saveUsers
  try {
    const data = fs.readFileSync(USERS_FILE, 'utf8');
    const users = JSON.parse(data);
    if (users.length === 0) {
      const accountId = 'acc_' + crypto.randomBytes(8).toString('hex');
      const salt = bcrypt.genSaltSync(10);
      const passwordHash = bcrypt.hashSync('admin', salt);
      users.push({
        accountId,
        username: 'admin',
        passwordHash,
        createdAt: new Date().toISOString()
      });
      fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
      console.log('[System] Default user created: admin / admin');
    }
  } catch(e) {}
}

function getUsers() {
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
  } catch (e) {
    return [];
  }
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

function registerUser(username, password) {
  const users = getUsers();
  if (users.find(u => u.username === username)) {
    throw new Error('Username already exists');
  }
  
  const accountId = 'acc_' + crypto.randomBytes(8).toString('hex');
  const salt = bcrypt.genSaltSync(10);
  const passwordHash = bcrypt.hashSync(password, salt);
  
  const newUser = {
    accountId,
    username,
    passwordHash,
    createdAt: new Date().toISOString()
  };
  
  users.push(newUser);
  saveUsers(users);
  
  return { accountId, username };
}

function loginUser(username, password) {
  const users = getUsers();
  const user = users.find(u => u.username === username);
  if (!user) {
    throw new Error('Invalid username or password');
  }
  
  const isValid = bcrypt.compareSync(password, user.passwordHash);
  if (!isValid) {
    throw new Error('Invalid username or password');
  }
  
  return { accountId: user.accountId, username: user.username };
}

module.exports = {
  initUsers,
  registerUser,
  loginUser
};
