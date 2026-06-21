(function initPolaContentUtils(global) {
  const TRANSLATABLE_SELECTOR = [
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'li',
    'td',
    'th',
    'blockquote',
    'figcaption',
    'dt',
    'dd',
    '[data-testid="tweetText"]',
    '[data-testid="tweetText"] div',
    '[data-testid="tweetText"] span',
    '[dir="auto"]'
  ].join(', ');

  function getTranslatableNodes(root) {
    const candidates = [];
    if (root.matches && root.matches(TRANSLATABLE_SELECTOR)) candidates.push(root);
    candidates.push(...root.querySelectorAll(TRANSLATABLE_SELECTOR));

    const uniqueCandidates = [...new Set(candidates)];
    const nodes = [];

    for (const node of uniqueCandidates) {
      if (shouldSkipNode(node)) continue;

      const text = getNodeText(node);
      if (!isMeaningfulText(text)) continue;
      if (hasBetterNestedCandidate(node, uniqueCandidates)) continue;

      nodes.push(node);
    }

    return nodes;
  }

  function shouldSkipNode(node) {
    if (node.closest?.('pre') || node.closest?.('code')) return true;
    if (node.dataset?.polaSkip === 'true') return true;
    if (node.tagName === 'P' && node.closest?.('li')) return true;
    const tweetText = node.closest?.('[data-testid="tweetText"]');
    if (tweetText && tweetText !== node) return true;
    return false;
  }

  function getNodeText(node) {
    return String(node.textContent || '').trim();
  }

  function isMeaningfulText(text) {
    if (text.length < 3) return false;
    return !/^[\d\s\-\.,:;\/\(\)\[\]·•]+$/.test(text);
  }

  function hasBetterNestedCandidate(node, candidates) {
    const tag = String(node.tagName || '').toUpperCase();
    const isSemanticTextBlock = /^(P|H1|H2|H3|H4|H5|H6|LI|TD|TH|BLOCKQUOTE|FIGCAPTION|DT|DD)$/.test(tag);

    if (isSemanticTextBlock) return false;
    if (node.attrs?.['data-testid'] === 'tweetText' || node.getAttribute?.('data-testid') === 'tweetText') return false;

    return candidates.some(child => (
      child !== node &&
      node.contains?.(child) &&
      isMeaningfulText(getNodeText(child)) &&
      !shouldSkipNode(child)
    ));
  }

  function replaceTextInNode(node, translatedText) {
    const shouldKeepInlineMedia = [...node.childNodes].some(n =>
      n.nodeType === 1 &&
      /^(IMG|SVG|VIDEO|AUDIO|CANVAS|IFRAME)$/i.test(n.tagName)
    );

    if (!shouldKeepInlineMedia) {
      node.textContent = translatedText;
      return;
    }

    const childElements = [...node.childNodes].filter(n =>
      n.nodeType === 1 &&
      /^(IMG|SVG|VIDEO|AUDIO|CANVAS|IFRAME)$/i.test(n.tagName)
    );
    node.textContent = translatedText;
    childElements.forEach(el => node.appendChild(el));
  }

  function hasEnglishResidue(sourceText, resultText, targetLang = '中文') {
    if (!isChineseTarget(targetLang)) return false;
    const source = String(sourceText || '');
    const result = String(resultText || '');
    if (!/[A-Za-z]/.test(source)) return false;
    if (!/[A-Za-z]{3,}/.test(result)) return false;
    if (normalizeComparableText(source) === normalizeComparableText(result)) return true;

    const cjkCount = (result.match(/[\u3400-\u9fff]/g) || []).length;
    const latinWords = extractLatinWords(result);
    if (latinWords.length < 4) return false;
    if (cjkCount >= latinWords.join('').length * 0.8) return false;
    return latinWords.some(word => new RegExp(`\\b${escapeRegExp(word)}\\b`, 'i').test(source));
  }

  function looksLikeEnglishSentence(text, targetLang = '中文') {
    if (!isChineseTarget(targetLang)) return false;
    if (findEnglishResidueFragments(text, targetLang).length > 0) return true;
    return looksLikeEnglishFragment(text, targetLang);
  }

  function findEnglishResidueFragments(text, targetLang = '中文') {
    if (!isChineseTarget(targetLang)) return [];
    const value = String(text || '');
    const fragments = [];
    const lineParts = value.split(/\n+/).map(part => part.trim()).filter(Boolean);
    for (const line of lineParts) {
      if (looksLikeEnglishFragment(line, targetLang)) fragments.push(line);
    }

    const sentencePattern = /(?:[✓×✕x]\s*)?[A-Z][A-Za-z0-9’'“”"(),:;\/\-\s]+[.!?：:]?/g;
    const matches = value.match(sentencePattern) || [];
    for (const match of matches) {
      const fragment = match.trim();
      if (looksLikeEnglishFragment(fragment, targetLang) && !fragments.includes(fragment)) {
        fragments.push(fragment);
      }
    }

    return fragments.slice(0, 20);
  }

  function looksLikeEnglishFragment(text, targetLang = '中文') {
    if (!isChineseTarget(targetLang)) return false;
    const naturalText = stripPreservableTechnicalTokens(text);
    const words = extractLatinWords(naturalText);
    if (words.length < 3) return false;
    const cjkCount = (String(text || '').match(/[\u3400-\u9fff]/g) || []).length;
    if (cjkCount > 0 && cjkCount >= words.join('').length * 0.6) return false;
    return /\b(the|and|that|this|when|with|without|human|agent|code|coding|validation|feedback|question|model|reviewer|producer|consumer|good|use|asking|success|failure|rule|backpressure|fast|slow|sensor|sensors|flow|session|redirect|received|expected|continue|enough|signal)\b/i.test(naturalText);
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

  function extractLatinWords(text) {
    return String(text || '').match(/[A-Za-z][A-Za-z'-]{2,}/g) || [];
  }

  function isChineseTarget(targetLang) {
    return /中文|Chinese|繁體|简体|簡體/i.test(String(targetLang || ''));
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

  const api = {
    TRANSLATABLE_SELECTOR,
    getTranslatableNodes,
    replaceTextInNode,
    hasEnglishResidue,
    looksLikeEnglishSentence,
    findEnglishResidueFragments
  };

  global.PolaContentUtils = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : global);
