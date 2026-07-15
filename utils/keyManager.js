const fs = require('fs');
const path = require('path');
const { generateKey } = require('../generate-key');

const KEYS_FILE = path.join(__dirname, '..', 'data', 'keys.json');
const ENV_FILE = path.join(__dirname, '..', '.env');

// Initialize / migrate keys on startup
function initKeys() {
  let keys = [];
  
  if (fs.existsSync(KEYS_FILE)) {
    try {
      keys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
    } catch (e) {
      console.error('Failed to parse keys.json', e);
    }
  }

  // Migrate from .env if any exist and aren't in keys.json
  if (fs.existsSync(ENV_FILE)) {
    const envContent = fs.readFileSync(ENV_FILE, 'utf8');
    const apiKeyMatch = envContent.match(/^API_KEYS=(.*)$/m);
    if (apiKeyMatch && apiKeyMatch[1]) {
      const legacyKeys = apiKeyMatch[1].split(',').map(k => k.trim()).filter(Boolean);
      let migrated = false;
      
      for (const lk of legacyKeys) {
        if (!keys.find(k => k.key === lk)) {
          keys.push({
            name: 'Legacy Key',
            key: lk,
            usageCount: 0,
            createdAt: new Date().toISOString()
          });
          migrated = true;
        }
      }
      
      if (migrated) {
        saveKeys(keys);
        console.log(`[Migration] Migrated legacy keys from .env to data/keys.json`);
      }
    }
  }
}

function getKeys(accountId) {
  if (!fs.existsSync(KEYS_FILE)) return [];
  try {
    let keys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
    if (accountId) {
      keys = keys.filter(k => k.accountId === accountId);
    }
    return keys;
  } catch (e) {
    return [];
  }
}

function saveKeys(keys) {
  const dir = path.dirname(KEYS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2), 'utf8');
}

function createKey(name, accountId) {
  const newKey = generateKey();
  const keys = getKeys(); // We need all keys to save back
  // Actually, getKeys(accountId) returns filtered. We should read raw keys here.
  let rawKeys = [];
  try { rawKeys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')); } catch(e){}
  
  rawKeys.push({
    accountId: accountId || 'system',
    name: name || 'Unnamed Key',
    key: newKey,
    usageCount: 0,
    usageHistory: {},
    createdAt: new Date().toISOString()
  });
  saveKeys(rawKeys);
  return newKey;
}

function deleteKey(keyValue, accountId) {
  let rawKeys = [];
  try { rawKeys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')); } catch(e){}
  const initialLength = rawKeys.length;
  
  const filtered = rawKeys.filter(k => {
    // Only delete if it matches the key AND the accountId
    if (k.key === keyValue) {
      if (accountId && k.accountId !== accountId) return true; // Keep it if not owner
      return false; // delete it
    }
    return true;
  });
  
  if (filtered.length !== initialLength) {
    saveKeys(filtered);
    return true;
  }
  return false;
}

function incrementUsage(keyValue) {
  let rawKeys = [];
  try { rawKeys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')); } catch(e){}
  const keyObj = rawKeys.find(k => k.key === keyValue);
  if (keyObj) {
    keyObj.usageCount = (keyObj.usageCount || 0) + 1;
    
    // Track daily usage
    if (!keyObj.usageHistory) keyObj.usageHistory = {};
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    keyObj.usageHistory[today] = (keyObj.usageHistory[today] || 0) + 1;
    
    saveKeys(rawKeys);
  }
}

function isValidKey(keyValue) {
  let rawKeys = [];
  try { rawKeys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')); } catch(e){}
  return !!rawKeys.find(k => k.key === keyValue);
}

function getKey(keyValue) {
  let rawKeys = [];
  try { rawKeys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')); } catch(e){}
  return rawKeys.find(k => k.key === keyValue);
}

module.exports = {
  initKeys,
  getKeys,
  createKey,
  deleteKey,
  incrementUsage,
  isValidKey,
  getKey
};
