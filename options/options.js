const DEFAULTS = {
  apiKey: 'sk-2c0a2ddb81274520a407bface4d2669f',
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  model: 'qwen-plus',
  targetLang: '中文',
  style: 'formal',
  customPrompt: '',
  highlightEnabled: true,
  splitRatio: 50
};

async function loadSettings() {
  const config = await new Promise(resolve => chrome.storage.local.get(DEFAULTS, resolve));

  document.getElementById('apiKey').value = config.apiKey;
  document.getElementById('baseUrl').value = config.baseUrl;
  document.getElementById('model').value = config.model;
  document.getElementById('targetLang').value = config.targetLang;
  document.getElementById('customPrompt').value = config.customPrompt;
  document.getElementById('highlightEnabled').checked = config.highlightEnabled;
  document.getElementById('splitRatio').value = config.splitRatio;
  document.getElementById('ratio-display').textContent = `${config.splitRatio}%`;

  const styleRadios = document.querySelectorAll('input[name="style"]');
  styleRadios.forEach(r => { r.checked = r.value === config.style; });
}

function getFormValues() {
  const style = [...document.querySelectorAll('input[name="style"]')]
    .find(r => r.checked)?.value || 'formal';
  return {
    apiKey: document.getElementById('apiKey').value.trim(),
    baseUrl: document.getElementById('baseUrl').value.trim() || DEFAULTS.baseUrl,
    model: document.getElementById('model').value.trim() || DEFAULTS.model,
    targetLang: document.getElementById('targetLang').value,
    style,
    customPrompt: document.getElementById('customPrompt').value.trim(),
    highlightEnabled: document.getElementById('highlightEnabled').checked,
    splitRatio: parseInt(document.getElementById('splitRatio').value, 10)
  };
}

function showToast() {
  const toast = document.getElementById('save-toast');
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), 2000);
}

document.getElementById('btn-save').addEventListener('click', () => {
  const values = getFormValues();
  chrome.storage.local.set(values, showToast);
});

document.getElementById('btn-reset').addEventListener('click', () => {
  if (!confirm('确认恢复默认设置？API Key 也会被清空。')) return;
  chrome.storage.local.set(DEFAULTS, () => {
    loadSettings();
    showToast();
  });
});

document.getElementById('btn-show-key').addEventListener('click', () => {
  const input = document.getElementById('apiKey');
  input.type = input.type === 'password' ? 'text' : 'password';
});

document.getElementById('splitRatio').addEventListener('input', (e) => {
  document.getElementById('ratio-display').textContent = `${e.target.value}%`;
});

// 测试 API 连接（委托给 service_worker 执行，避免 CORS）
document.getElementById('btn-test-api').addEventListener('click', async () => {
  const apiKey = document.getElementById('apiKey').value.trim();
  const baseUrl = document.getElementById('baseUrl').value.trim() || DEFAULTS.baseUrl;
  const model = document.getElementById('model').value.trim() || DEFAULTS.model;
  const resultEl = document.getElementById('test-result');

  if (!apiKey) {
    resultEl.textContent = '请先填写 API Key';
    resultEl.className = 'test-result error';
    return;
  }
  resultEl.textContent = '测试中…';
  resultEl.className = 'test-result';

  try {
    const resp = await chrome.runtime.sendMessage({
      action: 'TEST_API',
      apiKey,
      baseUrl,
      model
    });
    if (resp.ok) {
      resultEl.textContent = `✓ 连接成功：${resp.text}`;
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
