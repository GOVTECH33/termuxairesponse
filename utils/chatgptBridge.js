const fs = require('fs');
const path = require('path');
const net = require('net');
const { execFile } = require('child_process');
const CHROME_DEBUG_PORT = parseInt(process.env.CHROME_DEBUG_PORT || '9222', 10);
const MAX_MESSAGES_PER_SESSION = parseInt(process.env.MAX_MESSAGES_PER_SESSION || '10', 10);

// Tracks which browser tab belongs to which caller/userId, and how many
// messages have been sent in that tab so far.
const userTabs = new Map();          // userId -> targetId
const userMessageCounts = new Map(); // userId -> count

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(200);
    socket.on('connect', () => { socket.end(); resolve(true); });
    socket.on('timeout', () => { socket.destroy(); resolve(false); });
    socket.on('error', () => { socket.destroy(); resolve(false); });
    socket.connect(port, host);
  });
}



async function startDebugChrome(port = CHROME_DEBUG_PORT) {
  const open = await isPortOpen(port);
  if (open) {
    return { success: true, reason: 'Browser already open and listening on debug port.' };
  }

  const termuxChromium = '/data/data/com.termux/files/usr/bin/chromium-browser';
  if (!fs.existsSync(termuxChromium)) {
    console.warn(`[Warning] Termux Chromium not found at ${termuxChromium}. Make sure to install it via 'pkg install chromium'.`);
  }

  const args = [
    `--remote-debugging-port=${port}`,
    '--headless',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--single-process'
  ];

  const child = execFile(termuxChromium, args, {
    detached: true,
    stdio: 'ignore'
  }, (err) => {
    if (err) console.error('❌ execFile error spawning Termux Chromium:', err.message);
  });
  
  child.unref();

  return { success: true, reason: 'Spawned Termux Chromium in the background.' };
}

function getTargetId(target) {
  if (typeof target.targetId === 'function') return target.targetId();
  if (target._targetInfo && target._targetInfo.targetId) return target._targetInfo.targetId;
  return target.targetId || target._targetId;
}

const dismissWelcomePopup = async (page) => {
  return await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('a'));
    const stayLoggedOut = links.find(a => a.textContent.trim().includes('Stay logged out'));
    if (stayLoggedOut) { stayLoggedOut.click(); return true; }
    return false;
  });
};

/**
 * Sends a message to ChatGPT (via a real, already-logged-in Chrome tab) and
 * returns the assistant's reply as plain text.
 *
 * @param {string} message - the prompt to send
 * @param {string} userId - unique id for the caller/conversation, used to keep replies in the same tab
 * @returns {Promise<{reply: string}>}
 */
async function askChatGPT(message, userId = 'default_user') {
  await startDebugChrome(CHROME_DEBUG_PORT);

  let browser;
  let chatgptPage;
  try {
    const { default: puppeteer } = await import('puppeteer-core');
    browser = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${CHROME_DEBUG_PORT}`,
      defaultViewport: null
    });

    const targets = browser.targets();
    let targetId = userTabs.get(userId);
    let chatgptTarget = targetId ? targets.find(t => getTargetId(t) === targetId) : null;

    if (!chatgptTarget) {
      const assignedTargetIds = Array.from(userTabs.values());
      const freeChatGPTTarget = targets.find(t =>
        t.type() === 'page' &&
        t.url().includes('chatgpt.com') &&
        !assignedTargetIds.includes(getTargetId(t))
      );

      if (freeChatGPTTarget) {
        chatgptPage = await freeChatGPTTarget.page();
        userTabs.set(userId, getTargetId(freeChatGPTTarget));
        userMessageCounts.set(userId, 0);
      } else {
        chatgptPage = await browser.newPage();
        await chatgptPage.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36');
        await chatgptPage.evaluateOnNewDocument(() => {
          Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        });
        await chatgptPage.goto('https://chatgpt.com', { waitUntil: 'networkidle2' });
        userTabs.set(userId, getTargetId(chatgptPage.target()));
        userMessageCounts.set(userId, 0);
      }
    } else {
      chatgptPage = await chatgptTarget.page();
    }

    let count = (userMessageCounts.get(userId) || 0) + 1;
    userMessageCounts.set(userId, count);

    if (count > MAX_MESSAGES_PER_SESSION) {
      await chatgptPage.goto('https://chatgpt.com', { waitUntil: 'networkidle2' });
      userMessageCounts.set(userId, 1);
      await new Promise(r => setTimeout(r, 1000));
    }

    await dismissWelcomePopup(chatgptPage);
    await new Promise(r => setTimeout(r, 500));

    const editorSelector = 'div[contenteditable="true"], .ProseMirror, #prompt-textarea';
    try {
      await chatgptPage.waitForSelector(editorSelector, { timeout: 4000 });
    } catch (e) {
      await dismissWelcomePopup(chatgptPage);
      await new Promise(r => setTimeout(r, 800));
      await chatgptPage.waitForSelector(editorSelector, { timeout: 6000 });
    }

    await chatgptPage.click(editorSelector);
    await new Promise(r => setTimeout(r, 200));

    await chatgptPage.evaluate((sel, val) => {
      const el = document.querySelector(sel);
      if (el) {
        el.focus();
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') el.value = '';
        else el.innerText = '';
        document.execCommand('insertText', false, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, editorSelector, message);

    await new Promise(r => setTimeout(r, 300));

    const clicked = await chatgptPage.evaluate(() => {
      const btn = document.querySelector('button[data-testid*="send-button"], button[data-testid*="send"], button[aria-label="Send prompt"], button[data-testid*="Submit"]');
      if (btn && !btn.disabled) { btn.click(); return true; }
      return false;
    });

    if (!clicked) {
      await chatgptPage.focus(editorSelector);
      await chatgptPage.keyboard.press('Enter');
    }

    const responseSelector = 'div.markdown, div.prose, .markdown-new-styling';
    await chatgptPage.waitForSelector(responseSelector, { timeout: 10000 });

    let lastTextLength = 0;
    let stableCount = 0;
    let responseText = '';

    for (let i = 0; i < 50; i++) {
      await new Promise(r => setTimeout(r, 500));
      const current = await chatgptPage.evaluate((sel) => {
        const blocks = document.querySelectorAll(sel);
        if (blocks.length === 0) return { text: '', generating: true };
        const lastBlock = blocks[blocks.length - 1];
        const stopBtn = document.querySelector('button[aria-label*="Stop"], button[data-testid*="stop"]');
        return { text: lastBlock.innerText || '', generating: !!stopBtn };
      }, responseSelector);

      responseText = current.text;

      if (current.generating) {
        stableCount = 0;
      } else if (responseText.length > 0 && responseText.length === lastTextLength) {
        stableCount++;
        if (stableCount >= 2) break;
      } else {
        stableCount = 0;
      }
      lastTextLength = responseText.length;
    }

    browser.disconnect();

    if (!responseText) {
      throw new Error('No response text captured from ChatGPT.');
    }

    return { reply: responseText };

  } catch (error) {
    if (chatgptPage) {
      try {
        const shotPath = path.join(__dirname, '..', 'error_screenshot.png');
        await chatgptPage.screenshot({ path: shotPath });
        console.log('📸 Saved error screenshot to', shotPath);
      } catch (e) {}
    }
    if (browser) {
      try { browser.disconnect(); } catch (e) {}
    }
    throw error;
  }
}

async function stopDebugChrome(port = CHROME_DEBUG_PORT) {
  try {
    const { default: puppeteer } = await import('puppeteer-core');
    const browser = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${port}`,
      defaultViewport: null
    });
    await browser.close();
    userTabs.clear();
    userMessageCounts.clear();
    return { success: true, message: 'Browser stopped successfully.' };
  } catch (error) {
    return { success: false, message: 'Browser is already stopped or could not be reached.' };
  }
}

function getBridgeStatus() {
  return {
    port: CHROME_DEBUG_PORT,
    activeUsers: userTabs.size,
    totalMessagesSent: Array.from(userMessageCounts.values()).reduce((a, b) => a + b, 0)
  };
}

module.exports = { askChatGPT, startDebugChrome, stopDebugChrome, getBridgeStatus, isPortOpen };
