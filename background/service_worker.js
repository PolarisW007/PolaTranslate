importScripts('../lib/provider-presets.js');

// 默认配置。API Key 必须由用户在本地设置页填写，源码不内置任何密钥。
const SETTINGS_KEYS = Object.keys(PolaProviders.DEFAULTS);
chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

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

  // 初始化非敏感默认值，避免覆盖用户已保存的 Key。
  chrome.storage.local.get(SETTINGS_KEYS, (result) => {
    const normalized = PolaProviders.normalizeSettings(result);
    chrome.storage.local.set(normalized);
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

  if (msg.action === 'TRANSLATE_BATCH_TEXTS') {
    handleTranslateBatchTexts(msg).then(sendResponse).catch(() => sendResponse({ error: '内部错误' }));
    return true;
  }

  if (msg.action === 'GET_CONFIG') {
    chrome.storage.local.get(SETTINGS_KEYS, (config) => {
      const { apiKey, targetLang, splitRatio } = PolaProviders.getActiveConfig(config);
      sendResponse({ hasApiKey: Boolean(apiKey), targetLang, splitRatio });
    });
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
  const storedConfig = await new Promise(resolve =>
    chrome.storage.local.get(SETTINGS_KEYS, resolve)
  );
  const config = PolaProviders.getActiveConfig(storedConfig);
  if (!config.apiKey) return { error: 'NO_API_KEY' };

  try {
    const translation = await requestTranslation(config, msg.text);
    if (!translation.result) return { error: 'EMPTY_TRANSLATION', meta: translation.meta };
    if (translation.meta.englishResidue) {
      return {
        error: `ENGLISH_RESIDUE_AFTER_RETRY: 模型重试后仍返回英文，请检查模型或自定义 Prompt。输出片段：${translation.meta.resultSnippet}`,
        meta: translation.meta
      };
    }
    return { result: translation.result, meta: translation.meta };
  } catch (e) {
    return { error: e.message };
  }
}

async function handleTranslateBatchTexts(msg) {
  const storedConfig = await new Promise(resolve =>
    chrome.storage.local.get(SETTINGS_KEYS, resolve)
  );
  const config = PolaProviders.getActiveConfig(storedConfig);
  if (!config.apiKey) return { error: 'NO_API_KEY' };

  const items = Array.isArray(msg.items) ? msg.items : [];
  if (items.length === 0) return { translations: [] };

  try {
    const translations = await requestBatchTranslation(config, items);
    return { translations };
  } catch (e) {
    try {
      const translations = [];
      for (const item of items) {
        const translation = await requestTranslation(config, item.text || '');
        translations.push({
          id: item.id,
          result: translation.result,
          meta: Object.assign({}, translation.meta, { fallback: true })
        });
      }
      return { translations, fallback: true };
    } catch (fallbackError) {
      return { error: fallbackError.message || e.message };
    }
  }
}

async function requestTranslation(config, text) {
  const result = await callTranslationApi(config, text, false);
  let retried = false;
  let finalResult = result;
  const markedText = splitLeadingMarker(text);
  if ((!finalResult || needsStrictRetry(config, text, finalResult)) && markedText) {
    const markerResult = await callTranslationApi(config, markedText.body, true);
    if (markerResult && !needsStrictRetry(config, markedText.body, markerResult)) {
      retried = true;
      finalResult = `${markedText.marker}${markerResult}`;
    }
  }
  if (needsStrictRetry(config, text, finalResult)) {
    retried = true;
    const retryResult = await callTranslationApi(config, text, true);
    finalResult = retryResult || finalResult;
  }

  const englishResidue = needsStrictRetry(config, text, finalResult);
  return {
    result: finalResult,
    meta: {
      retried,
      englishResidue,
      provider: config.provider,
      model: config.model,
      targetLang: config.targetLang,
      sourceSnippet: compactSnippet(text),
      resultSnippet: compactSnippet(finalResult)
    }
  };
}

async function requestBatchTranslation(config, items) {
  const cleanItems = items.map((item, index) => ({
    id: item.id ?? index,
    text: String(item.text || '')
  }));
  const request = PolaProviders.buildChatRequest(config, [
    { role: 'system', content: buildBatchSystemPrompt(config) },
    { role: 'user', content: buildBatchUserPrompt(config, cleanItems) }
  ], {
    stream: false,
    maxTokens: estimateMaxTokens(cleanItems.map(item => item.text).join('\n\n')) + cleanItems.length * 80,
    extraBody: { temperature: 0.1 }
  });
  const resp = await fetch(request.url, request.init);
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(formatApiError(config, err, resp.status));
  }
  const data = await resp.json();
  const raw = sanitizeTranslationOutput(data.choices?.[0]?.message);
  const parsed = parseBatchTranslationJson(raw);
  const byId = new Map(parsed.translations.map(item => [String(item.id), item.text]));

  return cleanItems.map(item => {
    let result = sanitizeTranslationText(byId.get(String(item.id)) || '');
    const markedText = splitLeadingMarker(item.text);
    if ((!result || needsStrictRetry(config, item.text, result)) && markedText) {
      result = `${markedText.marker}${result || markedText.body}`;
    }
    return {
      id: item.id,
      result,
      meta: {
        retried: false,
        englishResidue: needsStrictRetry(config, item.text, result),
        provider: config.provider,
        model: config.model,
        targetLang: config.targetLang,
        sourceSnippet: compactSnippet(item.text),
        resultSnippet: compactSnippet(result),
        batch: true
      }
    };
  });
}

async function callTranslationApi(config, text, strictRetry) {
  const request = PolaProviders.buildChatRequest(config, [
    { role: 'system', content: buildSystemPrompt(config, strictRetry) },
    { role: 'user', content: buildUserTranslationPrompt(config, text, strictRetry) }
  ], {
    stream: false,
    maxTokens: estimateMaxTokens(text),
    extraBody: strictRetry ? { temperature: 0 } : { temperature: 0.2 }
  });
  const resp = await fetch(request.url, request.init);
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(formatApiError(config, err, resp.status));
  }
  const data = await resp.json();
  return sanitizeTranslationOutput(data.choices?.[0]?.message);
}

function buildBatchSystemPrompt(config) {
  return [
    buildCoreTranslationRules(config, true),
    '',
    '你正在批量翻译网页文本块。',
    '必须逐项翻译 input 中每个 text 字段，保持 id 不变。',
    '技术词、文件路径、API 路径、命令、变量名可以保留，但普通英文说明句必须翻译成目标语言。',
    '只输出严格 JSON，不要 Markdown，不要代码块，不要解释。JSON 格式：{"translations":[{"id":原id,"text":"译文"}]}'
  ].join('\n');
}

function buildBatchUserPrompt(config, items) {
  return [
    `请把以下 JSON 数组中每个 text 翻译成${config.targetLang}。`,
    'input:',
    JSON.stringify(items),
    '',
    'output JSON only:'
  ].join('\n');
}

function parseBatchTranslationJson(text) {
  const cleaned = sanitizeTranslationText(text);
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('BATCH_JSON_NOT_FOUND');
  const parsed = JSON.parse(candidate.slice(start, end + 1));
  if (!Array.isArray(parsed.translations)) throw new Error('BATCH_TRANSLATIONS_NOT_ARRAY');
  return parsed;
}

// 流式翻译段落，结果通过 safeSend 推回 content script
async function handleTranslateChunk(msg, tabId) {
  const storedConfig = await new Promise(resolve =>
    chrome.storage.local.get(SETTINGS_KEYS, resolve)
  );
  const config = PolaProviders.getActiveConfig(storedConfig);

  if (!config.apiKey) {
    safeSend(tabId, { action: 'CHUNK_ERROR', chunkId: msg.chunkId, error: 'NO_API_KEY' });
    return;
  }

  let resp;
  try {
    const request = PolaProviders.buildChatRequest(config, [
      { role: 'system', content: buildSystemPrompt(config) },
      { role: 'user', content: msg.text }
    ], { stream: true, maxTokens: estimateMaxTokens(msg.text) });
    resp = await fetch(request.url, request.init);
  } catch (e) {
    safeSend(tabId, { action: 'CHUNK_ERROR', chunkId: msg.chunkId, error: e.message });
    return;
  }

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    safeSend(tabId, {
      action: 'CHUNK_ERROR',
      chunkId: msg.chunkId,
      error: formatApiError(config, err, resp.status)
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
          const delta = sanitizeTranslationText(deltaObj.content || '');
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

function buildSystemPrompt(config, strictRetry = false) {
  if (config.customPrompt) {
    return [
      buildCoreTranslationRules(config, strictRetry),
      '',
      '用户附加要求：',
      config.customPrompt,
      '',
      buildNoReasoningRules(config.targetLang)
    ].join('\n');
  }
  const styleMap = { formal: '正式、专业', casual: '口语化、自然', academic: '学术、严谨' };
  const styleDesc = styleMap[config.style] || '正式、专业';
  return buildCoreTranslationRules(config, strictRetry, styleDesc);
}

function buildCoreTranslationRules(config, strictRetry = false, styleDesc = '正式、专业') {
  const strictLine = strictRetry
    ? `这是重试请求：上次输出没有充分翻译成${config.targetLang}。这次必须把所有英文普通句子翻译成${config.targetLang}。`
    : '';
  return [
    `你是一个专业翻译引擎。任务：把 <source> 标签内的完整文本翻译成${config.targetLang}，风格：${styleDesc}。`,
    strictLine,
    `必须翻译每一句英文普通文本，即使它很短、以 ✓/✕/数字/项目符号开头，也必须翻译。`,
    `除代码、URL、@用户名、型号、产品名和无法翻译的专有名词外，不要保留英文原句。`,
    buildNoReasoningRules(config.targetLang)
  ].filter(Boolean).join('\n');
}

function buildNoReasoningRules(targetLang) {
  return [
    `只输出${targetLang}译文。`,
    '不要输出解释、分析、标题、编号前缀或“译文：”。',
    '不要输出思考过程，不要输出 <think>、</think>、reasoning、analysis 或任何内部推理内容。',
    '保留原文中的项目符号、换行、emoji、数字和链接结构。'
  ].join('\n');
}

function buildUserTranslationPrompt(config, text, strictRetry = false) {
  const retryLine = strictRetry
    ? `请重新翻译。之前的输出仍包含未翻译英文，这次必须输出${config.targetLang}译文。`
    : `请翻译下面 <source> 标签内的文本。`;
  return [
    retryLine,
    '<source>',
    text,
    '</source>',
    '',
    `只返回${config.targetLang}译文，不要返回 <source> 标签。`
  ].join('\n');
}

function estimateMaxTokens(text) {
  const chars = String(text || '').length;
  return Math.min(2048, Math.max(256, Math.ceil(chars * 2.4) + 64));
}

// 测试 API 连接（由 options 页面委托，避免 CORS）
async function handleTestApi(msg) {
  const config = PolaProviders.getActiveConfig({
    settingsVersion: PolaProviders.DEFAULTS.settingsVersion,
    provider: msg.provider,
    providerConfigs: {
      [msg.provider]: {
        apiKey: msg.apiKey,
        baseUrl: msg.baseUrl,
        model: msg.model,
        planMode: msg.planMode,
        tokenPlanApiKey: msg.tokenPlanApiKey,
        tokenPlanBaseUrl: msg.tokenPlanBaseUrl
      }
    }
  });
  try {
    const request = PolaProviders.buildChatRequest(config, [
      { role: 'user', content: 'Say "OK" only.' }
    ], { maxTokens: 256, stream: false });
    const resp = await fetch(request.url, { ...request.init, signal: AbortSignal.timeout(25_000) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.error || data.base_resp?.status_code) {
      return { ok: false, error: formatApiError(config, data, resp.status) };
    }

    const text = sanitizeTranslationOutput(data.choices?.[0]?.message);
    if (!text) return { ok: false, error: '模型未返回正文，请检查模型配置后重试。' };
    return { ok: true, text };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function formatApiError(config, err, status) {
  const rawMessage = err.error?.message || err.base_resp?.status_msg || err.message || `HTTP ${status}`;
  const code = err.error?.code || err.base_resp?.status_code || err.error?.type || err.code || '';
  const details = code ? `${rawMessage} (${code})` : rawMessage;
  const message = config.apiKey ? details.replaceAll(config.apiKey, '[已隐藏]') : details;

  if (config.provider === 'minimax' && /2049|invalid api key/i.test(message)) {
    return `${message}。MiniMax 返回 2049 表示 Key 无效或未激活；如果你使用 sk-cp 开头的 Coding/Token Plan Key，请确认它在 MiniMax 控制台已开通 Chat Completions/OpenAI-compatible 文本模型权限，且不能和开放平台普通 API Key 混用。`;
  }

  return message;
}

function sanitizeTranslationOutput(message = {}) {
  const content = message.content || '';
  return sanitizeTranslationText(content);
}

function sanitizeTranslationText(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/^\s*(?:analysis|reasoning|思考过程)\s*[:：][\s\S]*?(?=\n{2,}|$)/i, '')
    .replace(/<\/?think>/gi, '')
    .replace(/<\/?thinking>/gi, '')
    .trim();
}

function needsStrictRetry(config, sourceText, translatedText) {
  if (!translatedText) return true;
  if (!isChineseTarget(config.targetLang)) return false;
  if (!/[A-Za-z]/.test(sourceText)) return false;

  const cleaned = sanitizeTranslationText(translatedText);
  const cjkCount = (cleaned.match(/[\u3400-\u9fff]/g) || []).length;
  const naturalLatinText = stripPreservableTechnicalTokens(cleaned);
  const latinCount = (naturalLatinText.match(/[A-Za-z]/g) || []).length;
  const sourceLatinCount = (String(sourceText).match(/[A-Za-z]/g) || []).length;
  const naturalLatinWords = naturalLatinText.match(/[A-Za-z][A-Za-z'-]{2,}/g) || [];

  if (cjkCount > 0 && naturalLatinWords.length <= 2) return false;

  if (normalizeForRetryCompare(sourceText) === normalizeForRetryCompare(cleaned)) return true;
  if (sourceLatinCount >= 8 && cjkCount === 0 && latinCount >= 8) return true;
  if (sourceLatinCount >= 20 && latinCount > cjkCount * 1.5 && cjkCount < 12) return true;

  return false;
}

function isChineseTarget(targetLang) {
  return /中文|Chinese|繁體|简体|簡體/i.test(String(targetLang || ''));
}

function normalizeForRetryCompare(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/[，。！？；：“”‘’]/g, match => ({
      '，': ',', '。': '.', '！': '!', '？': '?', '；': ';', '：': ':',
      '“': '"', '”': '"', '‘': "'", '’': "'"
    })[match] || match)
    .trim()
    .toLowerCase();
}

function compactSnippet(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
}

function splitLeadingMarker(text) {
  const match = String(text || '').match(/^(\s*[✓×✕x]\s+)(.+)$/i);
  if (!match) return null;
  return {
    marker: match[1],
    body: match[2].trim()
  };
}

function stripPreservableTechnicalTokens(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[@#][\w-]+/g, ' ')
    .replace(/\/[\w./:-]+/g, ' ')
    .replace(/\b[\w.-]+\/[\w./:-]+\b/g, ' ')
    .replace(/\b[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|css|scss|html|md|py|go|rs|java|kt|swift|php|rb|yml|yaml|toml|lock)\b/gi, ' ')
    .replace(/\b[A-Z_]{2,}\b/g, ' ')
    .replace(/\b(?:API|URL|HTTP|JSON|DOM|CSS|HTML|PDF|UI|CI|CD|JWT|SSO|SDK|CLI|PR|ID)\b/g, ' ')
    .replace(/\b[a-z]+(?:[A-Z][a-z0-9]+)+\b/g, ' ');
}
