#!/usr/bin/env node
const assert = require('node:assert/strict');
const {
  getTranslatableNodes,
  replaceTextInNode,
  hasEnglishResidue,
  looksLikeEnglishSentence,
  findEnglishResidueFragments
} = require('../lib/content-translation-utils.js');

class FakeText {
  constructor(text) {
    this.nodeType = 3;
    this.text = text;
  }

  get textContent() {
    return this.text;
  }
}

class FakeElement {
  constructor(tagName, attrs = {}, children = []) {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.attrs = attrs;
    this.dataset = {};
    this.parent = null;
    this.style = {};
    this.childNodes = children;
    for (const child of children) {
      if (child && typeof child === 'object') child.parent = this;
    }
  }

  get textContent() {
    return this.childNodes.map(child => child.textContent || '').join('');
  }

  set textContent(value) {
    this.childNodes = [new FakeText(value)];
    this.childNodes[0].parent = this;
  }

  appendChild(child) {
    child.parent = this;
    this.childNodes.push(child);
  }

  contains(other) {
    for (let node = other; node; node = node.parent) {
      if (node === this) return true;
    }
    return false;
  }

  closest(selector) {
    for (let node = this; node; node = node.parent) {
      if (node.matches?.(selector)) return node;
    }
    return null;
  }

  matches(selectorList) {
    return selectorList.split(',').some(selector => this.matchesOne(selector.trim()));
  }

  matchesOne(selector) {
    const tag = this.tagName.toLowerCase();
    if (/^[a-z0-9]+$/i.test(selector)) return tag === selector.toLowerCase();
    if (selector === '[data-testid="tweetText"]') return this.attrs['data-testid'] === 'tweetText';
    if (selector === '[data-testid="tweetText"] div') return tag === 'div' && this.closest('[data-testid="tweetText"]');
    if (selector === '[data-testid="tweetText"] span') return tag === 'span' && this.closest('[data-testid="tweetText"]');
    if (selector === '[dir="auto"]') return this.attrs.dir === 'auto';
    if (selector === '[lang][dir="auto"]') return Boolean(this.attrs.lang) && this.attrs.dir === 'auto';
    return false;
  }

  querySelectorAll(selectorList) {
    const out = [];
    const walk = node => {
      if (!(node instanceof FakeElement)) return;
      for (const child of node.childNodes) {
        if (child instanceof FakeElement) {
          if (child.matches(selectorList)) out.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return out;
  }
}

const text = value => new FakeText(value);
const el = (tag, attrs, children) => new FakeElement(tag, attrs, children);

const root = el('article', {}, [
  el('div', { dir: 'auto' }, [
    el('span', {}, [text('The Backpressure Loop Pattern for Coding Agents')])
  ]),
  el('div', { 'data-testid': 'tweetText', dir: 'auto' }, [
    el('span', {}, [text('Coding agents made code generation faster. ')]),
    el('span', {}, [text('They did not make code validation faster.')]),
    el('span', {}, [text('\n>>That is the bottleneck <<')])
  ]),
  el('div', { dir: 'auto' }, [
    el('span', {}, [text('× The human checks the build.')])
  ]),
  el('div', { dir: 'auto' }, [
    el('span', {}, [text('The better question is:')])
  ])
]);

const translations = new Map([
  ['The Backpressure Loop Pattern for Coding Agents', '编码代理的反压循环模式'],
  [
    'Coding agents made code generation faster. They did not make code validation faster.\n>>That is the bottleneck <<',
    '编码代理让代码生成更快了，但没有让代码验证更快。\n>>这才是瓶颈<<'
  ],
  ['× The human checks the build.', '× 人类检查构建。'],
  ['The better question is:', '更好的问题是：']
]);

const nodes = getTranslatableNodes(root);
assert.equal(nodes.length, 4, `expected 4 text blocks, got ${nodes.length}: ${nodes.map(n => n.textContent).join(' | ')}`);

for (const node of nodes) {
  const original = node.textContent.trim();
  const translated = translations.get(original);
  assert.ok(translated, `missing mock translation for: ${original}`);
  replaceTextInNode(node, translated);
}

const output = root.textContent;
for (const english of translations.keys()) {
  assert.equal(output.includes(english), false, `english residue found: ${english}`);
}
assert.match(output, /编码代理的反压循环模式/);
assert.match(output, /这才是瓶颈/);
assert.match(output, /人类检查构建/);
assert.match(output, /更好的问题是/);
assert.equal(
  hasEnglishResidue(
    'Coding agents made code generation faster. They did not make code validation faster.',
    'Coding agents made code generation faster. They did not make code validation faster.',
    '中文'
  ),
  true,
  'unchanged English sentence should be reported as residue'
);
assert.equal(
  hasEnglishResidue('The better question is:', '更好的问题是：', '中文'),
  false,
  'Chinese translation should not be reported as residue'
);
assert.equal(
  looksLikeEnglishSentence('Coding agents made code generation faster. They did not make code validation faster.', '中文'),
  true,
  'panel-level English sentence should be detected'
);
const mixedFragments = findEnglishResidueFragments(
  '1. 将反馈纳入智能体循环\n✓ A coding agent is a fast producer.\n× A human reviewer is a slow consumer.\n当所有有意义的反馈都来自人工时。',
  '中文'
);
assert.ok(
  mixedFragments.includes('✓ A coding agent is a fast producer.'),
  `missing check-line residue: ${JSON.stringify(mixedFragments)}`
);
assert.ok(
  mixedFragments.includes('× A human reviewer is a slow consumer.'),
  `missing cross-line residue: ${JSON.stringify(mixedFragments)}`
);

console.log(JSON.stringify({
  ok: true,
  blocks: nodes.length,
  output
}, null, 2));
