const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PROVIDER_KEYS_FILE = path.join(__dirname, '..', 'data', 'provider_keys.json');

function initProviderKeys() {
  const dir = path.dirname(PROVIDER_KEYS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(PROVIDER_KEYS_FILE)) {
    fs.writeFileSync(PROVIDER_KEYS_FILE, JSON.stringify([]), 'utf8');
  }
}

function getProviderKeys(accountId) {
  if (!fs.existsSync(PROVIDER_KEYS_FILE)) return [];
  try {
    let keys = JSON.parse(fs.readFileSync(PROVIDER_KEYS_FILE, 'utf8'));
    if (accountId) {
      keys = keys.filter(k => k.accountId === accountId);
    }
    return keys;
  } catch (e) {
    return [];
  }
}

function saveProviderKeys(keys) {
  const dir = path.dirname(PROVIDER_KEYS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(PROVIDER_KEYS_FILE, JSON.stringify(keys, null, 2), 'utf8');
}

function addProviderKey(accountId, provider, key, priority, baseUrl, model) {
  let keys = [];
  try { keys = JSON.parse(fs.readFileSync(PROVIDER_KEYS_FILE, 'utf8')); } catch(e){}
  
  const newKey = {
    id: crypto.randomBytes(8).toString('hex'),
    accountId,
    provider, // e.g. 'openai', 'anthropic', 'gemini', 'grok', 'custom'
    key,
    priority: parseInt(priority) || 1,
    baseUrl: baseUrl || null,
    model: model || null,
    createdAt: new Date().toISOString()
  };
  
  keys.push(newKey);
  saveProviderKeys(keys);
  return newKey;
}

function deleteProviderKey(accountId, keyId) {
  let keys = [];
  try { keys = JSON.parse(fs.readFileSync(PROVIDER_KEYS_FILE, 'utf8')); } catch(e){}
  const initialLength = keys.length;
  
  const filtered = keys.filter(k => {
    if (k.id === keyId && k.accountId === accountId) {
      return false; // delete
    }
    return true;
  });
  
  if (filtered.length !== initialLength) {
    saveProviderKeys(filtered);
    return true;
  }
  return false;
}

function updateProviderKey(accountId, keyId, updates) {
  let keys = [];
  try { keys = JSON.parse(fs.readFileSync(PROVIDER_KEYS_FILE, 'utf8')); } catch(e){}
  
  const keyIndex = keys.findIndex(k => k.id === keyId && k.accountId === accountId);
  if (keyIndex !== -1) {
    keys[keyIndex] = { ...keys[keyIndex], ...updates };
    saveProviderKeys(keys);
    return keys[keyIndex];
  }
  return null;
}

module.exports = {
  initProviderKeys,
  getProviderKeys,
  addProviderKey,
  updateProviderKey,
  deleteProviderKey
};
