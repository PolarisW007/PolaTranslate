(() => {
  const CONFIG_DEFAULTS = PolaProviders.DEFAULTS;
  const BUILD_VERSION = '1.1.6';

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
        <span class="pola-logo">◈ POLA<span style="color:#94a3b8">TRANSLATE</span><span style="color:#4b6280;font-size:10px;margin-left:6px">v${BUILD_VERSION}</span></span>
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
    const translatableNodes = PolaContentUtils.getTranslatableNodes(clonedBody);
    console.log('[PolaTranslate] 需翻译节点数:', translatableNodes.length);

    if (translatableNodes.length === 0) {
      setStatus('NO NODES');
      return;
    }

    setProgress(0);
    setStatus(`0/${translatableNodes.length}`);
    const cancelBtn = document.getElementById('pola-btn-cancel');
    if (cancelBtn) { cancelBtn.style.display = ''; cancelBtn.disabled = false; }
    let successCount = 0;
    let errorCount = 0;
    let unchangedCount = 0;
    let retryCount = 0;
    let residueCount = 0;
    let firstError = '';
    let firstDebug = '';
    let missingMetaCount = 0;
    let completedCount = 0;
    let repairedCount = 0;
    let nextBatchIndex = 0;
    const batchSize = 6;
    const batches = chunkNodes(translatableNodes, batchSize);
    const workerCount = Math.min(2, batches.length);

    const processNodeTranslation = (node, originalText, translation) => {
      const translated = translation.text;
      PolaContentUtils.replaceTextInNode(node, translated);
      const actualText = node.textContent.trim();
      node.style.opacity = '1';
      node.dataset.polaState = 'done';
      successCount++;
      if (translation.meta?.retried) retryCount++;
      if (translation.meta?.englishResidue) residueCount++;
      if (!translation.meta) missingMetaCount++;
      if (!firstDebug && translation.meta) {
        firstDebug = `src="${translation.meta.sourceSnippet || ''}" -> out="${translation.meta.resultSnippet || ''}"`;
      }
      if (normalizeComparableText(actualText) === normalizeComparableText(originalText)) {
        unchangedCount++;
        node.dataset.polaUnchanged = 'true';
      }
      if (PolaContentUtils.hasEnglishResidue(originalText, actualText, config.targetLang)) {
        residueCount++;
        node.dataset.polaResidue = 'true';
        node.style.outline = '1px dashed rgba(245,158,11,0.75)';
        node.style.outlineOffset = '2px';
        if (!firstDebug) firstDebug = `src="${compactSnippet(originalText)}" -> dom="${compactSnippet(actualText)}"`;
      }
    };

    const markNodeDone = () => {
      completedCount++;
      setProgress(Math.round((completedCount / translatableNodes.length) * 100));
      setStatus(cancelled ? 'ABORTED' : `${completedCount}/${translatableNodes.length}`);
    };

    const processNode = async (node, originalText) => {
      if (cancelled || !isActive) return;
      if (!originalText) {
        markNodeDone();
        return;
      }
      try {
        const translation = await translateText(originalText);
        if (cancelled || !isActive) return;
        processNodeTranslation(node, originalText, translation);
      } catch (e) {
        errorCount++;
        if (!firstError) firstError = e.message;
        node.style.opacity = '1';
        node.style.outline = '1px dashed rgba(239,68,68,0.5)';
        node.style.outlineOffset = '2px';
        node.title = `翻译失败: ${e.message}`;
        node.dataset.polaState = 'error';
      }
      markNodeDone();
    };

    const processBatch = async (batch) => {
      const items = [];
      for (const item of batch) {
        const originalText = item.node.textContent.trim();
        item.originalText = originalText;
        if (!originalText) continue;
        item.node.dataset.polaState = 'loading';
        item.node.style.opacity = '0.6';
        items.push({ id: item.index, text: originalText });
      }
      if (items.length === 0) {
        batch.forEach(markNodeDone);
        return;
      }

      try {
        const translations = await translateTextBatch(items);
        const byId = new Map(translations.map(item => [item.id, item]));
        for (const item of batch) {
          if (cancelled || !isActive) return;
          const translation = byId.get(item.index);
          if (!item.originalText) {
            markNodeDone();
            continue;
          }
          if (!translation) {
            await processNode(item.node, item.originalText);
            continue;
          }
          if (!translation.result || translation.meta?.englishResidue) {
            await processNode(item.node, item.originalText);
            continue;
          }
          processNodeTranslation(item.node, item.originalText, {
            text: translation.result?.trim() || '',
            meta: translation.meta || null
          });
          markNodeDone();
        }
      } catch (_) {
        for (const item of batch) {
          if (cancelled || !isActive) return;
          await processNode(item.node, item.originalText || item.node.textContent.trim());
        }
      }
    };

    const workers = Array.from({ length: workerCount }, async () => {
      while (!cancelled && isActive) {
        const index = nextBatchIndex++;
        if (index >= batches.length) break;
        await processBatch(batches[index]);
      }
    });
    await Promise.all(workers);

    if (!cancelled && isActive) {
      setProgress(100);
      if (cancelBtn) cancelBtn.style.display = 'none';
      let panelResidue = findPanelEnglishResidue(clonedBody);
      if (panelResidue) {
        const recovered = await translateResidualEnglishBlocks(clonedBody);
        if (recovered.count > 0) {
          repairedCount += recovered.count;
          retryCount += recovered.retryCount;
          residueCount += recovered.residueCount;
          if (!firstDebug && recovered.debug) firstDebug = recovered.debug;
          panelResidue = findPanelEnglishResidue(clonedBody);
        }
      }
      if (panelResidue) {
        residueCount++;
        if (!firstDebug) firstDebug = `panel="${panelResidue}"`;
      }
      if (successCount === 0 && errorCount > 0) {
        setStatus(`FAILED ${errorCount}/${translatableNodes.length}`);
        showToast(`翻译失败：${firstError || 'API 请求失败'}`);
      } else if (errorCount > 0) {
        setStatus(`PARTIAL ${completedCount}/${translatableNodes.length}`);
        showToast(`部分翻译失败：${errorCount} 段失败，首个错误：${firstError || '未知错误'}`);
      } else if (residueCount > 0) {
        const metaSuffix = missingMetaCount ? ` M${missingMetaCount}` : '';
        setStatus(`RESIDUE ${residueCount}/${translatableNodes.length}${metaSuffix}`);
        showToast(`检测到英文残留：${firstDebug || '请尝试 MiniMax-M2.7 或清空自定义 Prompt'}`);
      } else if (unchangedCount === successCount && successCount > 0 && config.targetLang !== 'English') {
        setStatus('NO CHANGE');
        showToast(`模型返回内容与原文基本一致。请确认目标语言是 ${config.targetLang}，或尝试重新测试 API。`);
      } else {
        const retrySuffix = retryCount ? ` R${retryCount}` : '';
        const metaSuffix = missingMetaCount ? ` M${missingMetaCount}` : '';
        const repairSuffix = repairedCount ? ` +${repairedCount}` : '';
        setStatus(`DONE ${config.targetLang || ''}${retrySuffix}${repairSuffix}${metaSuffix} ✓`.trim());
      }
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

  // ── 翻译文本（非流式，每段独立调用）──
  async function translateText(text) {
    const resp = await chrome.runtime.sendMessage({
      action: 'TRANSLATE_TEXT',
      text
    });

    if (!resp || resp.error) {
      throw new Error(resp?.error || 'TRANSLATE_TEXT_FAILED');
    }

    return {
      text: resp.result?.trim() || '',
      meta: resp.meta || null
    };
  }

  async function translateTextBatch(items) {
    const resp = await chrome.runtime.sendMessage({
      action: 'TRANSLATE_BATCH_TEXTS',
      items
    });

    if (!resp || resp.error) {
      throw new Error(resp?.error || 'TRANSLATE_BATCH_TEXTS_FAILED');
    }

    return Array.isArray(resp.translations) ? resp.translations : [];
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
        resultEl.textContent = translated.text || '(无结果)';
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

  function normalizeComparableText(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .replace(/[，。！？；：“”‘’]/g, match => ({
        '，': ',', '。': '.', '！': '!', '？': '?', '；': ';', '：': ':',
        '“': '"', '”': '"', '‘': "'", '’': "'"
      })[match] || match)
      .trim()
      .toLowerCase();
  }

  function chunkNodes(nodes, size) {
    const chunks = [];
    for (let i = 0; i < nodes.length; i += size) {
      chunks.push(nodes.slice(i, i + size).map((node, offset) => ({
        node,
        index: i + offset,
        originalText: ''
      })));
    }
    return chunks;
  }

  function findPanelEnglishResidue(root) {
    if (!isChineseTarget(config.targetLang)) return '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const text = compactSnippet(node.textContent || '');
        if (text.length < 18) return NodeFilter.FILTER_REJECT;
        if (node.parentElement?.closest?.('pre, code, a, [data-pola-skip="true"]')) return NodeFilter.FILTER_REJECT;
        if (PolaContentUtils.looksLikeEnglishSentence(text, config.targetLang)) return NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_REJECT;
      }
    });
    const found = walker.nextNode();
    return found ? compactSnippet(found.textContent) : '';
  }

  async function translateResidualEnglishBlocks(root) {
    const elements = findResidualEnglishElements(root).slice(0, 30);
    let count = 0;
    let retryCount = 0;
    let residueCount = 0;
    let debug = '';

    for (const element of elements) {
      if (cancelled || !isActive) break;
      const originalText = element.textContent.trim();
      const fragments = PolaContentUtils.findEnglishResidueFragments(originalText, config.targetLang);
      if (!originalText || fragments.length === 0) continue;

      try {
        element.dataset.polaState = 'rescue-loading';
        element.style.opacity = '0.6';
        const uniqueFragments = [...new Set(fragments)].slice(0, 8);
        let repairedText = originalText;
        for (const fragment of uniqueFragments) {
          const translation = await translateText(fragment);
          repairedText = replaceFragmentOnce(repairedText, fragment, translation.text);
          if (translation.meta?.retried) retryCount++;
        }
        PolaContentUtils.replaceTextInNode(element, repairedText);
        const actualText = element.textContent.trim();
        element.style.opacity = '1';
        element.dataset.polaState = 'rescue-done';
        count++;
        if (PolaContentUtils.findEnglishResidueFragments(actualText, config.targetLang).length > 0) {
          residueCount++;
          element.dataset.polaResidue = 'true';
          element.style.outline = '1px dashed rgba(245,158,11,0.75)';
          element.style.outlineOffset = '2px';
        }
        if (!debug) debug = `rescue src="${compactSnippet(originalText)}" -> out="${compactSnippet(actualText)}"`;
      } catch (e) {
        element.style.opacity = '1';
        element.dataset.polaState = 'rescue-error';
        element.title = `补翻失败: ${e.message}`;
      }
    }

    return { count, retryCount, residueCount, debug };
  }

  function replaceFragmentOnce(text, fragment, replacement) {
    const value = String(text || '');
    const needle = String(fragment || '').trim();
    const translated = String(replacement || '').trim();
    if (!needle || !translated) return value;
    const index = value.indexOf(needle);
    if (index >= 0) {
      return value.slice(0, index) + translated + value.slice(index + needle.length);
    }
    return value.replace(new RegExp(escapeRegExp(needle), 'i'), translated);
  }

  function findResidualEnglishElements(root) {
    const seen = new Set();
    const elements = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const text = compactSnippet(node.textContent || '');
        if (text.length < 18) return NodeFilter.FILTER_REJECT;
        if (node.parentElement?.closest?.('pre, code, a, [data-pola-skip="true"]')) return NodeFilter.FILTER_REJECT;
        if (PolaContentUtils.looksLikeEnglishSentence(text, config.targetLang)) return NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_REJECT;
      }
    });

    while (walker.nextNode()) {
      const textNode = walker.currentNode;
      const element = nearestResidualBlock(textNode.parentElement);
      if (!element || seen.has(element)) continue;
      seen.add(element);
      elements.push(element);
    }

    return elements;
  }

  function nearestResidualBlock(element) {
    let current = element;
    const root = document.getElementById('pola-content');
    while (current && current !== root) {
      const tag = String(current.tagName || '').toUpperCase();
      if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|FIGCAPTION|TD|TH|DT|DD)$/.test(tag)) return current;
      if (current.matches?.('[data-testid="tweetText"], [dir="auto"]')) return current;
      const text = current.textContent || '';
      if (text.length > 20 && text.length < 1200 && /^(DIV|SPAN)$/.test(tag)) return current;
      current = current.parentElement;
    }
    return element;
  }

  function isChineseTarget(targetLang) {
    return /中文|Chinese|繁體|简体|簡體/i.test(String(targetLang || ''));
  }

  function compactSnippet(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }


  async function getConfig() {
    return new Promise(resolve => {
      chrome.storage.local.get(CONFIG_DEFAULTS, cfg => {
        void chrome.runtime.lastError;
        resolve(PolaProviders.getActiveConfig(cfg || CONFIG_DEFAULTS));
      });
    });
  }
})();
