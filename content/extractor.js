// 利用 Readability 提取页面主内容段落列表
// 返回 Array<{ id, html, text, tagName }>
function extractPageChunks() {
  // 克隆文档，避免破坏原始页面
  const docClone = document.cloneNode(true);
  let article = null;
  try {
    const reader = new Readability(docClone);
    article = reader.parse();
  } catch (e) {
    console.warn('[PolaTranslate] Readability 解析失败，降级全量提取', e);
  }

  if (article && article.content) {
    return parseArticleContent(article.content);
  }
  // 降级：直接扫描 body 下的段落
  return fallbackExtract();
}

function parseArticleContent(htmlString) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');
  return collectBlocks(doc.body);
}

function fallbackExtract() {
  return collectBlocks(document.body);
}

const MAX_CHUNKS = 80;
const MIN_TEXT_LEN = 5;
const MERGE_THRESHOLD = 80; // 短于此长度的段落尝试与下一段合并

function collectBlocks(root) {
  const raw = [];
  const selector = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, td, th, figcaption';
  const nodes = root.querySelectorAll(selector);
  nodes.forEach(node => {
    // 用 textContent，innerText 在离屏 DOM（Readability 解析结果）中返回空
    const text = (node.textContent || '').trim();
    if (text.length < MIN_TEXT_LEN) return;
    raw.push({ text, tagName: node.tagName.toLowerCase() });
  });

  // 合并过短的普通段落（标题类不合并）
  const merged = [];
  const headings = new Set(['h1','h2','h3','h4','h5','h6']);
  let i = 0;
  while (i < raw.length) {
    const cur = raw[i];
    if (!headings.has(cur.tagName) && cur.text.length < MERGE_THRESHOLD && i + 1 < raw.length && !headings.has(raw[i+1].tagName)) {
      merged.push({ text: cur.text + ' ' + raw[i+1].text, tagName: cur.tagName });
      i += 2;
    } else {
      merged.push(cur);
      i++;
    }
  }

  // 截取上限
  const sliced = merged.slice(0, MAX_CHUNKS);

  return sliced.map((b, idx) => ({
    id: `pola-chunk-${idx}`,
    text: b.text,
    tagName: b.tagName
  }));
}

// 暴露到全局（content script 同作用域内使用）
window.__polaExtract = extractPageChunks;
