(() => {
  const CONFIG_DEFAULTS = {
    apiKey: 'sk-2c0a2ddb81274520a407bface4d2669f',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    targetLang: '中文',
    style: 'formal',
    highlightEnabled: true,
    splitRatio: 50,
    customPrompt: ''
  };

  let isActive = false;
  let cancelled = false;
  let config = {};
  let currentUrl = location.href;
  let navObserver = null;
  let navDebounceTimer = null;

  // ── 消息监听 ──
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === 'TOGGLE_TRANSLATE') {
      isActive ? deactivate() : activate();
      sendResponse({ ok: true });
      return true;
    }
    if (msg.action === 'GET_STATUS') {
      sendResponse({ active: isActive });
      return true;
    }
    if (msg.action === 'TRANSLATE_SELECTION') {
      showBubble(msg.text);
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  // ── 激活 ──
  async function activate() {
    if (isActive) return;
    config = await getConfig();
    if (!config.apiKey) {
      showToast('⚠️ 请先在设置页配置 API Key');
      chrome.runtime.openOptionsPage();
      return;
    }
    isActive = true;
    cancelled = false;
    currentUrl = location.href;
    buildPanel();
    startNavWatcher();
    translateCurrentPage();
  }

  // ── 关闭 ──
  function deactivate() {
    isActive = false;
    cancelled = true;
    stopNavWatcher();
    document.getElementById('pola-root')?.remove();
    document.getElementById('pola-bubble')?.remove();
    restorePageWidth();
  }

  // ── 构建固定右侧面板 ──
  function buildPanel() {
    document.getElementById('pola-root')?.remove();

    const ratio = config.splitRatio || 50;
    const panelPct = 100 - ratio;

    shrinkPage(ratio);

    const root = document.createElement('div');
    root.id = 'pola-root';
    root.style.cssText = `
      position: fixed; top: 0; right: 0;
      width: ${panelPct}%; height: 100vh;
      z-index: 2147483647;
      display: flex; flex-direction: column;
      background: #080f1a;
      box-shadow: -1px 0 0 rgba(34,211,238,0.12), -4px 0 24px rgba(0,0,0,0.5);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-sizing: border-box;
    `;
    root.innerHTML = `
      <div id="pola-toolbar">
        <span class="pola-logo">◈ POLA<span style="color:#94a3b8">TRANSLATE</span></span>
        <div id="pola-progress-wrap"><div id="pola-progress-bar"></div></div>
        <span id="pola-status-text">READY</span>
        <button class="pola-btn pola-btn-cancel" id="pola-btn-cancel">CANCEL</button>
        <button class="pola-btn pola-btn-close" id="pola-btn-close">✕</button>
      </div>
      <div id="pola-divider"></div>
      <div id="pola-content"></div>
    `;
    document.body.appendChild(root);

    root.querySelector('#pola-btn-close').addEventListener('click', deactivate);
    root.querySelector('#pola-btn-cancel').addEventListener('click', () => {
      cancelled = true;
      setStatus('ABORTED');
      root.querySelector('#pola-btn-cancel').disabled = true;
    });

    initDividerDrag();
  }

  // ── 压缩原页面宽度，为右侧面板让位 ──
  function shrinkPage(ratio) {
    document.documentElement.style.cssText += `
      width: ${ratio}% !important;
      max-width: ${ratio}% !important;
      box-sizing: border-box !important;
      overflow-x: hidden !important;
    `;
    // 初次隐藏 fixed 元素，SPA 导航后也会重新调用
    hidePageFixedEls();
  }

  // 找到并隐藏所有进入面板区域的 fixed/sticky 元素
  // 调用时机：激活时 + SPA 导航后（新页面可能有新 fixed 元素）
  function hidePageFixedEls() {
    const ratio = config.splitRatio || 50;
    const panelLeft = window.innerWidth * (ratio / 100);

    // 先还原上一次标记的元素（防止重复标记）
    document.querySelectorAll('[data-pola-orig-vis]').forEach(el => {
      el.style.zIndex = el.dataset.polaOrigZ || '';
      el.style.visibility = el.dataset.polaOrigVis || '';
      delete el.dataset.polaOrigZ;
      delete el.dataset.polaOrigVis;
    });

    // 重新扫描并隐藏：只隐藏「主体在面板区域内」的 fixed/sticky 元素
    // 判断依据：元素中心点 x > panelLeft（避免误隐藏左侧导航）
    document.querySelectorAll('*').forEach(el => {
      if (el.id && el.id.startsWith('pola-')) return;
      const st = window.getComputedStyle(el);
      if (st.position !== 'fixed' && st.position !== 'sticky') return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const centerX = rect.left + rect.width / 2;
      // 元素中心在面板区域内（超过 panelLeft）才隐藏
      if (centerX > panelLeft) {
        el.dataset.polaOrigZ = el.style.zIndex || '';
        el.dataset.polaOrigVis = el.style.visibility || '';
        el.style.setProperty('z-index', '0', 'important');
        el.style.setProperty('visibility', 'hidden', 'important');
      }
    });
  }

  function restorePageWidth() {
    const html = document.documentElement;
    html.style.removeProperty('width');
    html.style.removeProperty('max-width');
    html.style.removeProperty('box-sizing');
    html.style.removeProperty('overflow-x');
    // 还原所有被隐藏的 fixed/sticky 元素
    document.querySelectorAll('[data-pola-orig-vis]').forEach(el => {
      el.style.zIndex = el.dataset.polaOrigZ || '';
      el.style.visibility = el.dataset.polaOrigVis || '';
      delete el.dataset.polaOrigZ;
      delete el.dataset.polaOrigVis;
    });
  }

  // ── 对当前页面内容执行翻译 ──
  async function translateCurrentPage() {
    cancelled = false;
    const content = document.getElementById('pola-content');
    if (!content) return;

    // 等待页面内容稳定（SPA 切换后 DOM 需要渲染时间）
    await waitForContent();

    // 克隆主内容区域的 DOM
    const clonedBody = cloneMainContent();
    if (!clonedBody) {
      content.innerHTML = '<p style="color:#64748b;padding:32px 24px;font-family:monospace;font-size:12px;letter-spacing:.05em;background:#0f1923;margin:0">[ NO CONTENT EXTRACTED ]</p>';
      setStatus('EXTRACT FAIL');
      return;
    }

    // 将克隆的 DOM 放入右侧面板，保留完整结构
    content.innerHTML = '';
    // 强制白底深字，防止原页面 CSS 变量或透明背景透出
    clonedBody.style.cssText = (clonedBody.style.cssText || '') +
      ';background:#f8fafc!important;color:#1e293b!important;' +
      'box-shadow:none!important;border:none!important;' +
      'min-height:100%;width:100%;';
    content.appendChild(clonedBody);

    // 找出所有需要翻译的文本节点容器
    const translatableNodes = getTranslatableNodes(clonedBody);
    console.log('[PolaTranslate] 需翻译节点数:', translatableNodes.length);

    if (translatableNodes.length === 0) {
      setStatus('NO NODES');
      return;
    }

    setProgress(0);
    setStatus(`0/${translatableNodes.length}`);
    const cancelBtn = document.getElementById('pola-btn-cancel');
    if (cancelBtn) { cancelBtn.style.display = ''; cancelBtn.disabled = false; }

    for (let i = 0; i < translatableNodes.length; i++) {
      if (cancelled || !isActive) break;
      const node = translatableNodes[i];
      const originalText = node.textContent.trim();
      if (!originalText) continue;

      // 标记为翻译中
      node.dataset.polaState = 'loading';
      node.style.opacity = '0.6';

      try {
        const translated = await translateText(originalText);
        if (cancelled || !isActive) break;
        // 替换文本内容，保留子元素结构（如 <a>、<code>、<strong> 等）
        replaceTextInNode(node, translated);
        node.style.opacity = '1';
        node.dataset.polaState = 'done';
      } catch (e) {
        node.style.opacity = '1';
        node.style.outline = '1px dashed rgba(239,68,68,0.5)';
        node.style.outlineOffset = '2px';
        node.title = `翻译失败: ${e.message}`;
        node.dataset.polaState = 'error';
      }

      setProgress(Math.round(((i + 1) / translatableNodes.length) * 100));
      setStatus(cancelled ? 'ABORTED' : `${i + 1}/${translatableNodes.length}`);
    }

    if (!cancelled && isActive) {
      setStatus('DONE ✓');
      setProgress(100);
      if (cancelBtn) cancelBtn.style.display = 'none';
    }
  }

  // ── 等待内容区出现并稳定（SPA 路由切换后）──
  function waitForContent(timeout = 8000) {
    return new Promise(resolve => {
      const mainSelectors = [
        'article', 'main', '[role="main"]',
        '.markdown-content', '.markdown-body',
        '.doc-content', '.docs-content', '.content-body'
      ];

      const getContentText = () => {
        for (const sel of mainSelectors) {
          const el = document.querySelector(sel);
          if (el && el.textContent.trim().length > 50) return el.textContent.trim();
        }
        const ps = [...document.querySelectorAll('p')].filter(p => !p.closest('#pola-root'));
        return ps.map(p => p.textContent.trim()).join(' ');
      };

      // 记录当前内容指纹，等待内容实际变化（SPA 切换后内容会更新）
      const initialText = getContentText().slice(0, 200);
      let stableTimer = null;

      const check = () => {
        const newText = getContentText();
        if (newText.length > 50 && newText.slice(0, 200) !== initialText) {
          // 内容已变化，再等 500ms 让 DOM 完全稳定
          clearTimeout(stableTimer);
          stableTimer = setTimeout(() => {
            observer.disconnect();
            resolve();
          }, 500);
        }
      };

      // 如果是首次加载（初始内容即存在），直接 resolve
      if (initialText.length > 50 && !window.__polaLastUrl) {
        window.__polaLastUrl = location.href;
        return resolve();
      }
      // 如果 URL 未曾变过（首次翻译），也直接 resolve
      if (!window.__polaLastUrl || window.__polaLastUrl === location.href) {
        window.__polaLastUrl = location.href;
        return resolve();
      }
      window.__polaLastUrl = location.href;

      const timer = setTimeout(() => {
        observer.disconnect();
        resolve(); // 超时也继续（用现有内容翻译）
      }, timeout);

      const observer = new MutationObserver(check);
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
  }

  // ── 克隆主内容区域（保留完整 HTML 结构）──
  function cloneMainContent() {
    // 优先找语义化主内容容器（按精准度从高到低）
    const selectors = [
      'article',
      'main',
      '[role="main"]',
      '.markdown-content',
      '.markdown-body',
      '.doc-content',
      '.docs-content',
      '.article-content',
      '.post-content',
      '.entry-content',
      '.content-body',
      '#content',
      '.content',
      'section.content',
    ];

    let mainEl = null;
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && el.textContent.trim().length > 50) {
        mainEl = el;
        break;
      }
    }

    // 降级：找包含最多 p/h 标签的容器（排除导航栏、侧边栏等）
    if (!mainEl) {
      const skipKeywords = /nav|sidebar|menu|header|footer|aside|pola/i;
      const divs = [...document.querySelectorAll('div, section, main')].filter(el => {
        if (el.closest('#pola-root')) return false;
        if (skipKeywords.test(el.id + ' ' + el.className)) return false;
        return true;
      });
      // 找段落最多的容器
      mainEl = divs.reduce((best, el) => {
        const score = el.querySelectorAll('p, h1, h2, h3, li').length;
        const bestScore = best ? best.querySelectorAll('p, h1, h2, h3, li').length : 0;
        return score > bestScore ? el : best;
      }, null);
    }

    if (!mainEl) return null;

    const clone = mainEl.cloneNode(true);

    // 移除克隆中 pola 自身的元素
    clone.querySelectorAll('[id^="pola-"]').forEach(el => el.remove());

    // 修复图片路径（相对路径 → 绝对路径）
    clone.querySelectorAll('img[src]').forEach(img => {
      try {
        img.src = new URL(img.getAttribute('src'), location.href).href;
      } catch (_) {}
    });

    // 修复链接路径（让链接在原页面点击生效，而非在面板内跳转）
    clone.querySelectorAll('a[href]').forEach(a => {
      try {
        a.href = new URL(a.getAttribute('href'), location.href).href;
      } catch (_) {}
      a.target = '_blank'; // 在新标签打开，避免影响当前页面
      a.rel = 'noopener noreferrer';
    });

    // 代码块保留原样不翻译（标记）
    clone.querySelectorAll('pre, code').forEach(el => {
      el.dataset.polaSkip = 'true';
    });

    return clone;
  }

  // ── 获取所有可翻译的叶子节点 ──
  function getTranslatableNodes(root) {
    const selector = 'p, h1, h2, h3, h4, h5, h6, li, td, th, blockquote, figcaption, dt, dd';

    // 包含 root 本身（如果它就是段落/标题）
    const candidates = [];
    if (root.matches && root.matches(selector)) candidates.push(root);
    candidates.push(...root.querySelectorAll(selector));

    // 去重（Set 按引用去重）
    const seen = new Set();
    const nodes = [];
    for (const node of candidates) {
      if (seen.has(node)) continue;
      seen.add(node);

      // 跳过 pre/code 块内部
      if (node.closest('pre') || node.closest('code')) continue;
      if (node.dataset.polaSkip === 'true') continue;

      // 跳过嵌套（如 li 里的 p，避免重复翻译）
      if (node.tagName === 'P' && node.closest('li')) continue;

      const text = node.textContent.trim();
      if (text.length < 3) continue;
      // 跳过纯数字/符号行
      if (/^[\d\s\-\.,:;\/\(\)\[\]]+$/.test(text)) continue;

      nodes.push(node);
    }
    return nodes;
  }

  // ── 翻译文本（非流式，每段独立调用）──
  async function translateText(text) {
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
          { role: 'user', content: text }
        ],
        stream: false,
        max_tokens: 1000
      })
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error?.message || `HTTP ${resp.status}`);
    }

    const data = await resp.json();
    return data.choices?.[0]?.message?.content?.trim() || '';
  }

  // ── 将译文写回节点（保留子元素，只替换纯文本部分）──
  function replaceTextInNode(node, translatedText) {
    // 如果节点只有纯文本（无子元素），直接替换
    const hasChildElements = [...node.childNodes].some(n => n.nodeType === Node.ELEMENT_NODE);
    if (!hasChildElements) {
      node.textContent = translatedText;
      return;
    }

    // 有子元素（如 <a>、<strong>、<code>）时，只替换直接文本子节点
    // 把译文整体设为 node 的文本，子元素追加在末尾
    const childElements = [...node.childNodes].filter(n => n.nodeType === Node.ELEMENT_NODE);
    node.textContent = translatedText;
    childElements.forEach(el => node.appendChild(el));
  }

  // ── 监听 SPA 路由变化（三重保障）──
  function startNavWatcher() {
    stopNavWatcher();

    // ① 劫持 history.pushState / replaceState（注意：只劫持一次，防止重复嵌套）
    if (!window.__polaOrigPush) {
      window.__polaOrigPush = history.pushState;
      window.__polaOrigReplace = history.replaceState;

      history.pushState = function (...args) {
        window.__polaOrigPush.apply(history, args);
        onUrlMayChange('pushState');
      };
      history.replaceState = function (...args) {
        window.__polaOrigReplace.apply(history, args);
        onUrlMayChange('replaceState');
      };
    }

    // ② 监听 popstate（浏览器前进/后退）
    window.addEventListener('popstate', onUrlMayChangeEvent);

    // ③ 监听所有 <a> 点击（SPA 用 click handler 劫持，不一定触发 pushState）
    document.addEventListener('click', onDocClick, true);

    // ④ MutationObserver 兜底：监听 body 直接子节点变化
    navObserver = new MutationObserver(() => {
      onUrlMayChange('mutation');
    });
    navObserver.observe(document.body, { childList: true, subtree: false });
  }

  function stopNavWatcher() {
    window.removeEventListener('popstate', onUrlMayChangeEvent);
    document.removeEventListener('click', onDocClick, true);
    if (navObserver) { navObserver.disconnect(); navObserver = null; }
    // 恢复 history 方法
    if (window.__polaOrigPush) {
      history.pushState = window.__polaOrigPush;
      history.replaceState = window.__polaOrigReplace;
      delete window.__polaOrigPush;
      delete window.__polaOrigReplace;
    }
  }

  function onUrlMayChangeEvent() { onUrlMayChange('event'); }

  // 监听 <a> 点击后延迟检测 URL 变化（SPA 框架在 click 后才更新 URL）
  function onDocClick(e) {
    // 过滤掉插件面板内的点击
    if (e.target.closest('#pola-root')) return;
    const a = e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (!href || href === '#' || href.startsWith('javascript:')) return;

    // 判断是否是站内链接（同域）或相对路径
    let isSameOrigin = false;
    try {
      const url = new URL(href, location.href);
      isSameOrigin = url.origin === location.origin;
    } catch (_) {
      isSameOrigin = true; // 相对路径
    }
    if (!isSameOrigin) return; // 外站链接不处理

    // 延迟检测：给 SPA 框架时间处理路由
    setTimeout(() => onUrlMayChange('click-100'), 100);
    setTimeout(() => onUrlMayChange('click-500'), 500);
    setTimeout(() => onUrlMayChange('click-1200'), 1200);
  }

  function onUrlMayChange(source) {
    if (!isActive) return;
    clearTimeout(navDebounceTimer);
    navDebounceTimer = setTimeout(() => {
      const newUrl = location.href;
      if (newUrl !== currentUrl) {
        console.log('[PolaTranslate] 页面切换 via', source, ':', currentUrl, '->', newUrl);
        currentUrl = newUrl;
        onPageNavigated();
      }
    }, 300);
  }

  // ── 页面导航后重新翻译 ──
  function onPageNavigated() {
    if (!isActive) return;
    cancelled = true;

    const content = document.getElementById('pola-content');
    if (content) {
      content.innerHTML = '<div style="padding:32px 24px;color:#64748b;font-size:13px;font-family:monospace;letter-spacing:.04em;background:#0f1923">[ LOADING… ]</div>';
    }
    setStatus('LOADING…');
    setProgress(0);

    // 等待 SPA 完成路由切换并渲染新内容（等待 URL 稳定 + 新内容出现）
    // 用较长延迟确保旧内容已被框架替换
    setTimeout(() => {
      if (!isActive) return;
      cancelled = false;
      // 隐藏新页面可能出现的 fixed 元素
      hidePageFixedEls();
      translateCurrentPage();
    }, 600);

    // 再延迟一次重扫 fixed 元素（有些 SPA 的 fixed 元素是懒加载的）
    setTimeout(() => { if (isActive) hidePageFixedEls(); }, 1500);
  }

  // ── 拖拽分隔条 ──
  function initDividerDrag() {
    const divider = document.getElementById('pola-divider');
    const panel = document.getElementById('pola-root');
    if (!divider || !panel) return;

    let dragging = false, startX = 0, startPanelW = 0;

    divider.addEventListener('mousedown', (e) => {
      dragging = true;
      startX = e.clientX;
      startPanelW = panel.offsetWidth;
      document.body.style.userSelect = 'none';
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = startX - e.clientX;
      const newPanelW = Math.max(300, Math.min(window.innerWidth - 300, startPanelW + dx));
      const newPanelPct = (newPanelW / window.innerWidth) * 100;
      const newPagePct = 100 - newPanelPct;
      panel.style.width = `${newPanelPct}%`;
      shrinkPage(newPagePct);
    });

    document.addEventListener('mouseup', () => {
      if (dragging) {
        dragging = false;
        document.body.style.userSelect = '';
      }
    });
  }

  // ── 选中翻译气泡 ──
  function showBubble(selectedText) {
    if (!selectedText?.trim()) return;
    let bubble = document.getElementById('pola-bubble');
    if (!bubble) {
      bubble = document.createElement('div');
      bubble.id = 'pola-bubble';
      bubble.innerHTML = `
        <button id="pola-bubble-btn">翻译选中文字</button>
        <div id="pola-bubble-result"></div>
      `;
      document.body.appendChild(bubble);
      document.addEventListener('mousedown', (e) => {
        if (!bubble.contains(e.target)) bubble.classList.remove('visible');
      });
    }

    const sel = window.getSelection();
    if (sel?.rangeCount > 0) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      bubble.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 380))}px`;
      bubble.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - 120)}px`;
    }
    bubble.classList.add('visible');

    const resultEl = document.getElementById('pola-bubble-result');
    resultEl.textContent = '';
    const btn = document.getElementById('pola-bubble-btn');
    btn.onclick = async () => {
      btn.textContent = '翻译中…'; btn.disabled = true;
      try {
        const translated = await translateText(selectedText);
        resultEl.textContent = translated || '(无结果)';
      } catch (e) {
        resultEl.textContent = `错误: ${e.message}`;
      }
      btn.textContent = '翻译选中文字'; btn.disabled = false;
    };
  }

  // ── 工具函数 ──
  function setProgress(pct) {
    const bar = document.getElementById('pola-progress-bar');
    if (bar) bar.style.width = `${pct}%`;
  }

  function setStatus(text) {
    const el = document.getElementById('pola-status-text');
    if (el) el.textContent = text;
  }

  function showToast(msg) {
    let t = document.getElementById('pola-error-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'pola-error-toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('visible');
    setTimeout(() => t.classList.remove('visible'), 4000);
  }

  function buildSystemPrompt(cfg) {
    if (cfg.customPrompt) return cfg.customPrompt;
    const styleMap = { formal: '正式、专业', casual: '口语化、自然', academic: '学术、严谨' };
    return `你是专业翻译助手。将以下文本翻译成${cfg.targetLang}，风格：${styleMap[cfg.style] || '正式、专业'}。只输出译文，不解释，不加前缀。`;
  }

  async function getConfig() {
    return new Promise(resolve => {
      chrome.storage.local.get(CONFIG_DEFAULTS, cfg => {
        void chrome.runtime.lastError;
        resolve(cfg || CONFIG_DEFAULTS);
      });
    });
  }
})();
