require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { apiKeyAuth } = require('./middleware/auth');
const { askChatGPT, startDebugChrome, stopDebugChrome, getBridgeStatus, isPortOpen } = require('./utils/chatgptBridge');
const UnifiedAIService = require('./utils/UnifiedAIService');
const keyManager = require('./utils/keyManager');
const userManager = require('./utils/userManager');
const providerKeyManager = require('./utils/providerKeyManager');
const { verifyToken, generateToken } = require('./middleware/dashboardAuth');

// Initialize databases and migrate if needed
keyManager.initKeys();
userManager.initUsers();
providerKeyManager.initProviderKeys();

const app = express();
let PORT = process.env.PORT || 4001;

app.use(cors());
app.use(express.json());

// Serve static frontend portal
app.use(express.static(path.join(__dirname, 'public')));

// Basic request log so you can see who is calling the service
app.use((req, res, next) => {
  if (!req.path.startsWith('/admin/status')) { // Don't log spammy status polls
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  }
  next();
});

// Health check — no API key needed, useful for uptime monitoring
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'chatgpt-bridge-service' });
});

// User Auth Endpoints
app.post('/api/auth/register', (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password required.' });
    const user = userManager.registerUser(username, password);
    res.json({ success: true, accountId: user.accountId, username: user.username });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password required.' });
    const user = userManager.loginUser(username, password);
    const token = generateToken(user);
    res.json({ success: true, token, accountId: user.accountId, username: user.username });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

// Admin endpoint: Get Bridge Status
app.get('/admin/status', verifyToken, async (req, res) => {
  const status = getBridgeStatus();
  status.isBrowserRunning = await isPortOpen(status.port);
  status.uptime = process.uptime();
  res.json(status);
});

// Admin endpoint: Restart Browser
app.post('/admin/browser/restart', verifyToken, async (req, res) => {
  console.log('[Admin] Restarting browser requested...');
  const stopResult = await stopDebugChrome();
  console.log('[Admin] Stop result:', stopResult.message);
  const startResult = await startDebugChrome();
  console.log('[Admin] Start result:', startResult.reason);
  res.json({ success: startResult.success, message: 'Browser restart initiated.', details: { stop: stopResult, start: startResult } });
});

// Admin endpoint: List all API Keys for the logged in user
app.get('/admin/keys', verifyToken, (req, res) => {
  res.json({ keys: keyManager.getKeys(req.user.accountId) });
});

// Admin endpoint: Generate new API Key for the logged in user
app.post('/admin/keys/generate', verifyToken, (req, res) => {
  const name = req.body.name || 'Unnamed Key';
  const newKey = keyManager.createKey(name, req.user.accountId);
  res.json({ success: true, key: newKey, name: name });
});

// Admin endpoint: Delete an API Key
app.delete('/admin/keys/:key', verifyToken, (req, res) => {
  const success = keyManager.deleteKey(req.params.key, req.user.accountId);
  res.json({ success });
});

// Admin endpoints for Provider API Keys
app.get('/admin/provider-keys', verifyToken, (req, res) => {
  res.json({ keys: providerKeyManager.getProviderKeys(req.user.accountId) });
});

app.post('/admin/provider-keys', verifyToken, (req, res) => {
  const { provider, key, priority, baseUrl, model } = req.body;
  if (!provider || !key) return res.status(400).json({ error: 'Provider and Key are required.' });
  const newKey = providerKeyManager.addProviderKey(req.user.accountId, provider, key, priority, baseUrl, model);
  res.json({ success: true, key: newKey });
});

app.put('/admin/provider-keys/:id', verifyToken, (req, res) => {
  const { provider, key, priority, baseUrl, model } = req.body;
  const updates = {};
  if (provider !== undefined) updates.provider = provider;
  if (key !== undefined) updates.key = key;
  if (priority !== undefined) updates.priority = parseInt(priority) || 1;
  if (baseUrl !== undefined) updates.baseUrl = baseUrl || null;
  if (model !== undefined) updates.model = model || null;
  
  const updatedKey = providerKeyManager.updateProviderKey(req.user.accountId, req.params.id, updates);
  if (updatedKey) {
    res.json({ success: true, key: updatedKey });
  } else {
    res.status(404).json({ error: 'Key not found.' });
  }
});

app.delete('/admin/provider-keys/:id', verifyToken, (req, res) => {
  const success = providerKeyManager.deleteProviderKey(req.user.accountId, req.params.id);
  res.json({ success });
});

// ----------------------------------------------------
// Everything below this line requires a valid API key
// ----------------------------------------------------
app.use(apiKeyAuth);

/**
 * POST /api/generate
 * Body: { "message": "your prompt", "userId": "optional-id-to-keep-context" }
 * Header: Schollora-Api-Key: <key>
 *
 * Returns: { "reply": "...", "userId": "..." }
 */
app.post('/api/generate', async (req, res) => {
  const { message, userId = 'default_user' } = req.body || {};

  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Field "message" is required and must be a non-empty string.' });
  }

  try {
    const result = await UnifiedAIService.generate(message, req.user.accountId);
    res.json({ reply: result.reply, userId, source: result.source });
  } catch (error) {
    console.error('❌ Unified AI Service error:', error.message);
    res.status(502).json({ error: 'Failed to get a response from any AI provider.', details: error.message });
  }
});

function startServer(port) {
  const server = app.listen(port, '0.0.0.0')
    .on('listening', async () => {
      console.log('==================================================');
      console.log(`🚀 ChatGPT Bridge microservice running on: http://localhost:${port}`);
      console.log(`🔑 Protected endpoint: POST http://localhost:${port}/api/generate  (needs Schollora-Api-Key header)`);
      console.log('==================================================');

      console.log('⏳ Starting debug Chrome at startup...');
      const chromeResult = await startDebugChrome();
      console.log('[Startup] Debug Chrome status:', chromeResult.reason);
    })
    .on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`⚠️ Port ${port} is already in use. Trying port ${port + 1}...`);
        startServer(port + 1);
      } else {
        console.error('❌ Server failed to start:', err);
      }
    });
}

startServer(PORT);
