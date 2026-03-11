// 默认配置
const DEFAULT_CONFIG = {
  apiKey: 'sk-2c0a2ddb81274520a407bface4d2669f',
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  model: 'qwen-plus',
  targetLang: '中文',
  style: 'formal',
  highlightEnabled: true,
  splitRatio: 50,
  customPrompt: ''
};

// 安全发送消息，忽略"接收端不存在"的错误
function safeSend(tabId, msg) {
  chrome.tabs.sendMessage(tabId, msg).catch(() => {});
}

// 安装/更新时初始化右键菜单 & 预写入默认配置
chrome.runtime.onInstalled.addListener(() => {
  // contextMenus.create 重复调用会报错，先全删再建
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'pola-translate-page',
      title: '用 PolaTranslate 翻译此页',
      contexts: ['page']
    });
    chrome.contextMenus.create({
      id: 'pola-translate-selection',
      title: '翻译选中文字',
      contexts: ['selection']
    });
  });

  // 只在 apiKey 为空时写入默认值，避免覆盖用户已保存的设置
  chrome.storage.local.get('apiKey', (result) => {
    if (!result.apiKey) {
      chrome.storage.local.set(DEFAULT_CONFIG);
    }
  });
});

// 右键菜单点击
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'pola-translate-page') {
    safeSend(tab.id, { action: 'TOGGLE_TRANSLATE' });
  } else if (info.menuItemId === 'pola-translate-selection') {
    safeSend(tab.id, { action: 'TRANSLATE_SELECTION', text: info.selectionText });
  }
});

// 快捷键命令
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'toggle-translate') {
    safeSend(tab.id, { action: 'TOGGLE_TRANSLATE' });
  }
});

// 消息处理中心
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'PING') {
    sendResponse({ pong: true });
    return false;
  }

  if (msg.action === 'TRANSLATE_CHUNK') {
    const tabId = sender.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: 'NO_TAB_ID' });
      return false;
    }
    handleTranslateChunk(msg, tabId).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  if (msg.action === 'TRANSLATE_TEXT') {
    handleTranslateText(msg).then(sendResponse).catch(() => sendResponse({ error: '内部错误' }));
    return true;
  }

  if (msg.action === 'GET_CONFIG') {
    chrome.storage.local.get(DEFAULT_CONFIG, (config) => sendResponse(config));
    return true;
  }

  if (msg.action === 'TEST_API') {
    handleTestApi(msg).then(sendResponse).catch(() => sendResponse({ ok: false, error: '内部错误' }));
    return true;
  }

  return false;
});

// 翻译单段文本（选中气泡翻译），非流式
async function handleTranslateText(msg) {
  const config = await new Promise(resolve =>
    chrome.storage.local.get(DEFAULT_CONFIG, resolve)
  );
  if (!config.apiKey) return { error: 'NO_API_KEY' };

  try {
    const resp = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: buildSystemPrompt(config) },
          { role: 'user', content: msg.text }
        ],
        stream: false
      })
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      return { error: err.error?.message || `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    return { result: data.choices[0].message.content };
  } catch (e) {
    return { error: e.message };
  }
}

// 流式翻译段落，结果通过 safeSend 推回 content script
async function handleTranslateChunk(msg, tabId) {
  const config = await new Promise(resolve =>
    chrome.storage.local.get(DEFAULT_CONFIG, resolve)
  );

  if (!config.apiKey) {
    safeSend(tabId, { action: 'CHUNK_ERROR', chunkId: msg.chunkId, error: 'NO_API_KEY' });
    return;
  }

  let resp;
  try {
    resp = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: buildSystemPrompt(config) },
          { role: 'user', content: msg.text }
        ],
        stream: true
      })
    });
  } catch (e) {
    safeSend(tabId, { action: 'CHUNK_ERROR', chunkId: msg.chunkId, error: e.message });
    return;
  }

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    safeSend(tabId, {
      action: 'CHUNK_ERROR',
      chunkId: msg.chunkId,
      error: err.error?.message || `HTTP ${resp.status}`
    });
    return;
  }

  try {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let done = false;

    while (!done) {
      const { done: streamDone, value } = await reader.read();
      done = streamDone;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
      }

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') {
          safeSend(tabId, { action: 'CHUNK_DONE', chunkId: msg.chunkId });
          return;
        }
        try {
          const parsed = JSON.parse(raw);
          const deltaObj = parsed.choices?.[0]?.delta || {};
          // 只取 content，忽略 reasoning_content（Qwen 思维链内容）
          const delta = deltaObj.content || '';
          if (delta) {
            safeSend(tabId, { action: 'CHUNK_DELTA', chunkId: msg.chunkId, delta });
          }
        } catch (_) {}
      }
    }

    safeSend(tabId, { action: 'CHUNK_DONE', chunkId: msg.chunkId });
  } catch (e) {
    safeSend(tabId, { action: 'CHUNK_ERROR', chunkId: msg.chunkId, error: e.message });
  }
}

function buildSystemPrompt(config) {
  if (config.customPrompt) return config.customPrompt;
  const styleMap = { formal: '正式、专业', casual: '口语化、自然', academic: '学术、严谨' };
  const styleDesc = styleMap[config.style] || '正式、专业';
  return `你是一个专业翻译助手。请将用户提供的文本翻译成${config.targetLang}，翻译风格要求：${styleDesc}。只输出译文，不要解释，不要加任何前缀。`;
}

// 测试 API 连接（由 options 页面委托，避免 CORS）
async function handleTestApi(msg) {
  const { apiKey, baseUrl, model } = msg;
  try {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Say "OK" only.' }],
        max_tokens: 5,
        stream: false
      })
    });
    if (resp.ok) {
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content || '(empty)';
      return { ok: true, text };
    } else {
      const err = await resp.json().catch(() => ({}));
      return { ok: false, error: err.error?.message || `HTTP ${resp.status}` };
    }
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
