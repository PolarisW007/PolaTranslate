#!/usr/bin/env node
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const apiKey = process.env.MINIMAX_TOKEN_PLAN_API_KEY || process.env.MINIMAX_API_KEY;
const baseUrl = process.env.MINIMAX_TOKEN_PLAN_BASE_URL || process.env.MINIMAX_BASE_URL || 'https://api.minimaxi.com/v1';
const model = process.env.POLATRANSLATE_TEST_MODEL || 'MiniMax-M3.1-Flash';

if (!apiKey) {
  console.log(JSON.stringify({
    ok: true,
    skipped: true,
    reason: 'MINIMAX_API_KEY or MINIMAX_TOKEN_PLAN_API_KEY is not set'
  }, null, 2));
  process.exit(0);
}

const providerSrc = fs.readFileSync('lib/provider-presets.js', 'utf8');
const backgroundSrc = fs.readFileSync('background/service_worker.js', 'utf8')
  .replace("importScripts('../lib/provider-presets.js');", '')
  .replace(/chrome\.runtime[\s\S]*?return false;\n\}\);/, '')
  .replace(/chrome\.contextMenus[\s\S]*?\}\);\n\n\/\/ 快捷键命令[\s\S]*?\}\);/, '');

const ctx = {
  globalThis: {},
  fetch,
  console,
  chrome: {
    tabs: { sendMessage: () => ({ catch() {} }) },
    storage: { local: { get() {} } },
    runtime: { onInstalled: { addListener() {} } },
    contextMenus: { removeAll() {}, create() {} },
    commands: { onCommand: { addListener() {} } }
  }
};
ctx.globalThis = ctx;

vm.runInNewContext(providerSrc, ctx);
vm.runInNewContext(backgroundSrc, ctx);

const config = ctx.PolaProviders.getActiveConfig({
  settingsVersion: ctx.PolaProviders.DEFAULTS.settingsVersion,
  provider: 'minimax',
  targetLang: '中文',
  style: 'formal',
  providerConfigs: {
    minimax: {
      planMode: 'token',
      tokenPlanApiKey: apiKey,
      tokenPlanBaseUrl: baseUrl,
      model
    }
  }
});

const samples = [
  'The Backpressure Loop Pattern for Coding Agents',
  'Coding agents made code generation faster. They did not make code validation faster.',
  '>>That is the bottleneck <<',
  '✓ A coding agent is a fast producer.',
  '× A human reviewer is a slow consumer.',
  '× The human checks the build.',
  'The better question is:'
];

async function main() {
  const results = [];
  for (const source of samples) {
    const translation = await ctx.requestTranslation(config, source);
    results.push({
      source,
      result: translation.result,
      retried: translation.meta.retried,
      englishResidue: translation.meta.englishResidue
    });
    assert.equal(translation.meta.englishResidue, false, `English residue after retry: ${source} -> ${translation.result}`);
    assert.match(translation.result, /[\u3400-\u9fff]/, `Missing Chinese output: ${source} -> ${translation.result}`);
  }

  console.log(JSON.stringify({
    ok: true,
    provider: 'minimax',
    model,
    baseUrl,
    samples: results
  }, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
