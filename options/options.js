const DEFAULTS = PolaProviders.DEFAULTS;
let currentSettings = PolaProviders.normalizeSettings(DEFAULTS);
let renderedProviderId = currentSettings.provider;

function providerOptionsHtml() {
  return Object.values(PolaProviders.PROVIDERS)
    .map(provider => `<option value="${provider.id}">${provider.label}</option>`)
    .join('');
}

function renderModelPicker(provider, model) {
  const picker = document.getElementById('model-preset');
  picker.replaceChildren();
  for (const id of provider.models) picker.add(new Option(id, id));
  picker.add(new Option('自定义模型…', ''));
  picker.value = provider.models.includes(model) ? model : '';
  document.getElementById('model').value = picker.value ? '' : model;
  updateModelFields();
}

function updateModelFields() {
  const hasPreset = Boolean(document.getElementById('model-preset').value);
  document.getElementById('custom-model-field').hidden = hasPreset;
}

async function loadSettings() {
  const stored = await new Promise(resolve => chrome.storage.local.get(Object.keys(DEFAULTS), resolve));
  currentSettings = PolaProviders.normalizeSettings(stored);

  document.getElementById('provider').innerHTML = providerOptionsHtml();
  renderProviderConfig(currentSettings.provider);

  document.getElementById('targetLang').value = currentSettings.targetLang;
  document.getElementById('customPrompt').value = currentSettings.customPrompt;
  document.getElementById('highlightEnabled').checked = currentSettings.highlightEnabled;
  document.getElementById('splitRatio').value = currentSettings.splitRatio;
  document.getElementById('ratio-display').textContent = `${currentSettings.splitRatio}%`;

  document.querySelectorAll('input[name="style"]').forEach(radio => {
    radio.checked = radio.value === currentSettings.style;
  });
}

function renderProviderConfig(providerId) {
  const provider = PolaProviders.getProvider(providerId);
  const providerConfig = PolaProviders.getProviderConfig(currentSettings, provider.id);
  renderedProviderId = provider.id;

  document.getElementById('provider').value = provider.id;
  document.getElementById('apiKey').value = providerConfig.apiKey || '';
  document.getElementById('baseUrl').value = providerConfig.baseUrl || provider.baseUrl;
  renderModelPicker(provider, providerConfig.model || provider.model);
  document.getElementById('tokenPlanApiKey').value = providerConfig.tokenPlanApiKey || '';
  document.getElementById('tokenPlanBaseUrl').value = providerConfig.tokenPlanBaseUrl || provider.tokenPlanBaseUrl || provider.baseUrl;
  document.querySelectorAll('input[name="planMode"]').forEach(radio => {
    radio.checked = radio.value === (providerConfig.planMode || PolaProviders.STANDARD_PLAN);
  });

  const docs = document.getElementById('provider-docs');
  docs.innerHTML = provider.docsUrl
    ? `默认端点来自供应商公开文档：<a href="${provider.docsUrl}" target="_blank">${provider.docsUrl}</a>`
    : '自定义供应商需填写 OpenAI-compatible Chat Completions 端点';

  const baseHint = document.getElementById('base-url-hint');
  const tokenPlanHint = document.getElementById('token-plan-url-hint');
  if (provider.id === 'minimax') {
    baseHint.textContent = 'Pola 当前项目默认使用 https://api.minimaxi.com/v1；如果你的 Key 来自国际站，可手动改为 https://api.minimax.io/v1';
    tokenPlanHint.textContent = '填写 MiniMax Token Plan 订阅 SK。国际站端点可改为 https://api.minimax.io/v1。';
  } else {
    baseHint.textContent = '';
    tokenPlanHint.textContent = '';
  }

  updatePlanFields();
}

function getSelectedPlanMode() {
  return [...document.querySelectorAll('input[name="planMode"]')]
    .find(radio => radio.checked)?.value || PolaProviders.STANDARD_PLAN;
}

function captureProviderForm() {
  return {
    apiKey: document.getElementById('apiKey').value.trim(),
    baseUrl: document.getElementById('baseUrl').value.trim(),
    model: document.getElementById('model-preset').value || document.getElementById('model').value.trim(),
    planMode: getSelectedPlanMode(),
    tokenPlanApiKey: document.getElementById('tokenPlanApiKey').value.trim(),
    tokenPlanBaseUrl: document.getElementById('tokenPlanBaseUrl').value.trim()
  };
}

function persistVisibleProviderInMemory() {
  const providerId = renderedProviderId || currentSettings.provider;
  currentSettings = PolaProviders.upsertProviderConfig(currentSettings, providerId, captureProviderForm());
}

function getFormValues() {
  persistVisibleProviderInMemory();
  const style = [...document.querySelectorAll('input[name="style"]')]
    .find(radio => radio.checked)?.value || 'formal';
  const active = PolaProviders.getActiveConfig(currentSettings);

  return Object.assign({}, currentSettings, {
    provider: active.provider,
    apiKey: active.apiKey,
    baseUrl: active.baseUrl,
    model: active.model,
    planMode: active.planMode,
    targetLang: document.getElementById('targetLang').value,
    style,
    customPrompt: document.getElementById('customPrompt').value.trim(),
    highlightEnabled: document.getElementById('highlightEnabled').checked,
    splitRatio: parseInt(document.getElementById('splitRatio').value, 10)
  });
}

function updatePlanFields() {
  const isTokenPlan = getSelectedPlanMode() === PolaProviders.TOKEN_PLAN;
  document.querySelectorAll('.token-plan-fields').forEach(el => {
    el.classList.toggle('is-active', isTokenPlan);
  });
}

function showToast() {
  const toast = document.getElementById('save-toast');
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), 2000);
}

document.getElementById('model-preset').addEventListener('change', updateModelFields);

document.getElementById('provider').addEventListener('change', (event) => {
  persistVisibleProviderInMemory();
  const nextProvider = event.target.value;
  currentSettings.provider = nextProvider;
  renderProviderConfig(nextProvider);
});

document.querySelectorAll('input[name="planMode"]').forEach(radio => {
  radio.addEventListener('change', updatePlanFields);
});

document.getElementById('btn-save').addEventListener('click', () => {
  const values = getFormValues();
  currentSettings = PolaProviders.normalizeSettings(values);
  chrome.storage.local.set(values, showToast);
});

document.getElementById('btn-reset').addEventListener('click', () => {
  if (!confirm('确认恢复默认设置？API Key 与 Token Plan Key 也会被清空。')) return;
  currentSettings = PolaProviders.normalizeSettings(DEFAULTS);
  chrome.storage.local.set(currentSettings, () => {
    loadSettings();
    showToast();
  });
});

document.getElementById('btn-show-key').addEventListener('click', () => {
  const input = document.getElementById('apiKey');
  input.type = input.type === 'password' ? 'text' : 'password';
});

document.getElementById('btn-show-token-key').addEventListener('click', () => {
  const input = document.getElementById('tokenPlanApiKey');
  input.type = input.type === 'password' ? 'text' : 'password';
});

document.getElementById('splitRatio').addEventListener('input', (event) => {
  document.getElementById('ratio-display').textContent = `${event.target.value}%`;
});

// 测试 API 连接（委托给 service_worker 执行，避免 CORS）
document.getElementById('btn-test-api').addEventListener('click', async () => {
  persistVisibleProviderInMemory();
  const active = PolaProviders.getActiveConfig(currentSettings);
  const resultEl = document.getElementById('test-result');

  if (!active.apiKey) {
    resultEl.textContent = active.planMode === PolaProviders.TOKEN_PLAN
      ? '请先填写 Token Plan API Key'
      : '请先填写 API Key';
    resultEl.className = 'test-result error';
    return;
  }
  resultEl.textContent = '测试中…';
  resultEl.className = 'test-result';

  try {
    const resp = await chrome.runtime.sendMessage({
      action: 'TEST_API',
      provider: active.provider,
      apiKey: active.planMode === PolaProviders.TOKEN_PLAN ? '' : active.apiKey,
      baseUrl: active.planMode === PolaProviders.TOKEN_PLAN
        ? PolaProviders.getProviderConfig(currentSettings, active.provider).baseUrl
        : active.baseUrl,
      model: active.model,
      planMode: active.planMode,
      tokenPlanApiKey: active.planMode === PolaProviders.TOKEN_PLAN ? active.apiKey : '',
      tokenPlanBaseUrl: active.planMode === PolaProviders.TOKEN_PLAN ? active.baseUrl : ''
    });
    if (resp.ok) {
      resultEl.textContent = `✓ ${active.providerLabel} 连接成功：${resp.text}`;
      resultEl.className = 'test-result ok';
    } else {
      resultEl.textContent = `✗ 错误：${resp.error}`;
      resultEl.className = 'test-result error';
    }
  } catch (e) {
    resultEl.textContent = `✗ 发送失败：${e.message}`;
    resultEl.className = 'test-result error';
  }
});

loadSettings();
