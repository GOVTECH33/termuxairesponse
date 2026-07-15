const { getProviderKeys } = require('./providerKeyManager');
const { askChatGPT } = require('./chatgptBridge');

async function callOpenAI(apiKey, message, baseUrl = 'https://api.openai.com/v1/chat/completions', model = 'gpt-3.5-turbo') {
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      messages: [{ role: 'user', content: message }]
    })
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenAI/xAI API error: ${response.status} ${response.statusText} - ${errText}`);
  }
  const data = await response.json();
  return data.choices[0].message.content;
}

async function callAnthropic(apiKey, message, baseUrl = 'https://api.anthropic.com/v1/messages', model = 'claude-3-haiku-20240307') {
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: model,
      max_tokens: 1024,
      messages: [{ role: 'user', content: message }]
    })
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Anthropic API error: ${response.status} ${response.statusText} - ${errText}`);
  }
  const data = await response.json();
  return data.content[0].text;
}

async function callGemini(apiKey, message, baseUrl = 'https://generativelanguage.googleapis.com/v1beta', model = 'gemini-2.5-flash') {
  const url = `${baseUrl}/models/${model}:generateContent?key=${apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: message }] }]
    })
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error: ${response.status} ${response.statusText} - ${errText}`);
  }
  const data = await response.json();
  return data.candidates[0].content.parts[0].text;
}

async function callGrok(apiKey, message, baseUrl = 'https://api.x.ai/v1/chat/completions', model = 'grok-2-latest') {
  // xAI is generally OpenAI compatible
  return callOpenAI(apiKey, message, baseUrl, model);
}

async function generate(message, accountId) {
  let keys = getProviderKeys(accountId);
  
  // Sort keys by priority (ascending: 1 is highest priority)
  keys.sort((a, b) => a.priority - b.priority);

  for (const keyObj of keys) {
    try {
      console.log(`[UnifiedAIService] Attempting to use provider: ${keyObj.provider} (Priority: ${keyObj.priority})`);
      let reply;
      switch (keyObj.provider.toLowerCase()) {
        case 'openai':
          reply = await callOpenAI(keyObj.key, message, keyObj.baseUrl || 'https://api.openai.com/v1/chat/completions', keyObj.model || 'gpt-3.5-turbo');
          break;
        case 'claude':
        case 'anthropic':
          reply = await callAnthropic(keyObj.key, message, keyObj.baseUrl || 'https://api.anthropic.com/v1/messages', keyObj.model || 'claude-3-haiku-20240307');
          break;
        case 'gemini':
          reply = await callGemini(keyObj.key, message, keyObj.baseUrl || 'https://generativelanguage.googleapis.com/v1beta', keyObj.model || 'gemini-2.5-flash');
          break;
        case 'grok':
          reply = await callGrok(keyObj.key, message, keyObj.baseUrl || 'https://api.x.ai/v1/chat/completions', keyObj.model || 'grok-2-latest');
          break;
        case 'custom':
          reply = await callOpenAI(keyObj.key, message, keyObj.baseUrl, keyObj.model);
          break;
        default:
          throw new Error(`Unsupported provider: ${keyObj.provider}`);
      }
      return { reply, source: keyObj.provider };
    } catch (err) {
      console.error(`[UnifiedAIService] Provider ${keyObj.provider} failed: ${err.message}`);
      // Continue to next priority key
    }
  }

  // If all keys fail or none configured, fallback to scrapper
  console.log(`[UnifiedAIService] All provider keys failed or none configured. Falling back to Scraper API.`);
  try {
    const fallbackResult = await askChatGPT(message, accountId);
    return { reply: fallbackResult.reply, source: 'scraper' };
  } catch (err) {
    console.error(`[UnifiedAIService] Fallback Scraper also failed: ${err.message}`);
    throw new Error('All AI providers and fallback failed.');
  }
}

module.exports = {
  generate
};
