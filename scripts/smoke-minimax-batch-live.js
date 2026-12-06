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
      planMode: 'tokenPlan',
      tokenPlanApiKey: apiKey,
      tokenPlanBaseUrl: baseUrl,
      model
    }
  }
});

const samples = [
  'FAIL auth/session.test.ts',
  'Expected redirect to /login for expired session.',
  'Received 200 from /dashboard.',
  'That is enough signal for the agent to continue.',
  'The rule:',
  'Success should be compressed. Failure should be actionable.',
  'Backpressure is not free.',
  'Fast sensors improve flow.',
  'Slow sensors choke it.'
];

async function main() {
  const items = samples.map((text, id) => ({ id, text }));
  const translations = await ctx.requestBatchTranslation(config, items);
  for (const item of translations) {
    assert.equal(item.meta.englishResidue, false, `Unexpected residue: ${item.result}`);
    assert.match(item.result, /[\u3400-\u9fff]/, `Missing Chinese output: ${item.result}`);
  }
  console.log(JSON.stringify({
    ok: true,
    provider: 'minimax',
    model,
    baseUrl,
    samples: translations
  }, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
