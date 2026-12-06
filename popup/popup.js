const styleLabels = { formal: '正式', casual: '口语', academic: '学术' };

function init() {
  // 1. 先读配置
  chrome.storage.local.get(Object.keys(PolaProviders.DEFAULTS), (storedConfig) => {
    void chrome.runtime.lastError;
    const config = PolaProviders.getActiveConfig(storedConfig || {});

    document.getElementById('info-lang').textContent = config.targetLang || '中文';
    document.getElementById('info-style').textContent = styleLabels[config.style] || '正式';
    document.getElementById('info-provider').textContent = config.providerLabel;
    document.getElementById('info-model').textContent = config.model || '未设置';
    document.getElementById('info-key').textContent = config.apiKey
      ? '已配置'
      : '未设置';

    if (!config.apiKey) {
      document.getElementById('no-key-tip').style.display = 'block';
    }

    // 2. 查询当前标签页
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      void chrome.runtime.lastError;
      const tab = tabs && tabs[0];

      if (!tab || !tab.id) {
        document.getElementById('btn-toggle').disabled = true;
        document.getElementById('status-label').textContent = '不支持此页面';
        setupOptions();
        return;
      }

      // 3. 先绑定按钮事件（不依赖状态查询结果）
      document.getElementById('btn-toggle').addEventListener('click', () => {
        chrome.tabs.sendMessage(tab.id, { action: 'TOGGLE_TRANSLATE' }, () => {
          void chrome.runtime.lastError;
        });
        setTimeout(() => window.close(), 50);
      });

      setupOptions();

      // 4. 异步查询翻译状态，更新按钮文字（不影响按钮可点击性）
      chrome.tabs.sendMessage(tab.id, { action: 'GET_STATUS' }, (resp) => {
        void chrome.runtime.lastError;
        const active = resp?.active || false;
        updateBtn(active);
      });
    });
  });
}

function setupOptions() {
  document.getElementById('open-options').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
  const tipLink = document.getElementById('tip-open-options');
  if (tipLink) {
    tipLink.addEventListener('click', (e) => {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
    });
  }
}

function updateBtn(active) {
  const btn = document.getElementById('btn-toggle');
  const dot = document.getElementById('status-dot');
  const label = document.getElementById('status-label');
  const row = document.getElementById('status-row');
  const btnText = btn.querySelector('.btn-text');
  const btnIcon = btn.querySelector('.btn-icon');
  const tag = document.querySelector('.status-tag');
  if (active) {
    if (btnText) btnText.textContent = '关闭翻译';
    else btn.textContent = '关闭翻译';
    if (btnIcon) btnIcon.textContent = '■';
    btn.classList.add('active');
    dot.classList.add('active');
    label.textContent = 'TRANSLATING';
    row.classList.add('active');
    if (tag) { tag.textContent = 'ACTIVE'; tag.style.background = 'rgba(74,222,128,0.12)'; tag.style.borderColor = 'rgba(74,222,128,0.35)'; tag.style.color = '#4ade80'; }
  } else {
    if (btnText) btnText.textContent = '开始翻译';
    else btn.textContent = '开始翻译';
    if (btnIcon) btnIcon.textContent = '▶';
    btn.classList.remove('active');
    dot.classList.remove('active');
    label.textContent = 'STANDBY';
    row.classList.remove('active');
    if (tag) { tag.textContent = 'READY'; tag.style.background = ''; tag.style.borderColor = ''; tag.style.color = ''; }
  }
}

init();
