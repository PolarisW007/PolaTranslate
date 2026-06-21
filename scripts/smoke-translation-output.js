#!/usr/bin/env node
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const providerSrc = fs.readFileSync('lib/provider-presets.js', 'utf8');
const backgroundSrc = fs.readFileSync('background/service_worker.js', 'utf8')
  .replace("importScripts('../lib/provider-presets.js');", '')
  .replace(/chrome\.runtime[\s\S]*?return false;\n\}\);/, '')
  .replace(/chrome\.contextMenus[\s\S]*?\}\);\n\n\/\/ 快捷键命令[\s\S]*?\}\);/, '');

const ctx = {
  globalThis: {},
  chrome: {
    tabs: { sendMessage: () => ({ catch() {} }) },
    storage: { local: { get() {} } },
    runtime: { onInstalled: { addListener() {} } },
    contextMenus: { removeAll() {}, create() {} },
    commands: { onCommand: { addListener() {} } }
  },
  console
};
ctx.globalThis = ctx;

vm.runInNewContext(providerSrc, ctx);
vm.runInNewContext(backgroundSrc, ctx);

const source = 'The better question is:';
assert.equal(
  ctx.needsStrictRetry({ targetLang: '中文' }, source, 'The better question is:'),
  true,
  'English-only output should trigger strict retry for Chinese target'
);
assert.equal(
  ctx.needsStrictRetry({ targetLang: '中文' }, source, '更好的问题是：'),
  false,
  'Chinese output should not trigger strict retry'
);

const cleaned = ctx.sanitizeTranslationText('<think>hidden</think>\n\n更好的问题是：');
assert.equal(cleaned, '更好的问题是：');

const prompt = ctx.buildUserTranslationPrompt({ targetLang: '中文' }, '✓ A coding agent is a fast producer.', true);
assert.match(prompt, /<source>/);
assert.match(prompt, /必须输出中文译文/);

console.log(JSON.stringify({
  ok: true,
  cleaned,
  retryEnglish: true
}, null, 2));
