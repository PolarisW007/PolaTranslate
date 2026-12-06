#!/usr/bin/env node
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const context = vm.createContext({ AbortSignal });
const events = {};
let stored = {};
let storageAccess;

const on = name => ({ addListener(handler) { events[name] = handler; } });
context.chrome = {
  storage: { local: {
    get(_, resolve) { resolve(stored); },
    set(value) { stored = value; },
    setAccessLevel({ accessLevel }) { storageAccess = accessLevel; }
  } },
  runtime: { onInstalled: on('installed'), onMessage: on('message') },
  contextMenus: { onClicked: on('clicked'), removeAll(done) { done(); }, create() {} },
  commands: { onCommand: on('command') }
};
const load = filename => vm.runInContext(fs.readFileSync(path.join(root, filename), 'utf8'), context);
context.importScripts = () => load('lib/provider-presets.js');
load('background/service_worker.js');

const providers = context.PolaProviders;
const flash = 'MiniMax-M3.1-Flash';
const knownApi = 'https://api.minimax.io/v1';

function send(message) {
  return new Promise(resolve => events.message(message, {}, resolve));
}

async function main() {
  events.installed();
  const initial = providers.getActiveConfig(stored);
  assert.equal(initial.model, flash);
  assert.equal(initial.planMode, 'tokenPlan');
  assert.equal(initial.apiKey, '');
  assert.equal(storageAccess, 'TRUSTED_CONTEXTS');
  const config = await send({ action: 'GET_CONFIG' });
  assert.deepEqual(Object.keys(config).sort(), ['hasApiKey', 'splitRatio', 'targetLang']);
  assert.equal(config.hasApiKey, false);

  const flatDashScope = providers.getActiveConfig({ model: 'qwen-max', apiKey: 'test-credential' });
  assert.equal(flatDashScope.provider, 'aliyun');
  assert.equal(flatDashScope.apiKey, 'test-credential');
  assert.equal(flatDashScope.model, 'qwen-max');

  for (const model of ['MiniMax-M3', 'MiniMax-M2.7', 'MiniMax-M2.5', 'MiniMax-M3.1-Flash-Preview']) {
    const raw = {
      provider: 'minimax', splitRatio: 62,
      providerConfigs: {
        minimax: { model, planMode: 'token', tokenPlanApiKey: 'test-plan-credential', tokenPlanBaseUrl: knownApi },
        aliyun: { model: 'qwen-max', apiKey: 'test-aliyun-credential' }
      }
    };
    const normalized = providers.normalizeSettings(raw);
    const active = providers.getActiveConfig(normalized);
    assert.equal(active.model, flash);
    assert.equal(active.apiKey, 'test-plan-credential');
    assert.equal(active.baseUrl, knownApi);
    assert.equal(active.splitRatio, 62);
    assert.equal(raw.providerConfigs.minimax.model, model);
    assert.equal(normalized.providerConfigs.aliyun.apiKey, 'test-aliyun-credential');
    assert.equal(JSON.stringify(providers.normalizeSettings(normalized)), JSON.stringify(normalized));
  }

  stored = providers.upsertProviderConfig(stored, 'minimax', {
    model: 'MiniMax-M3', tokenPlanApiKey: 'test-plan-credential'
  });
  const selected = providers.getActiveConfig(stored);
  assert.equal(selected.model, 'MiniMax-M3');
  assert.equal((await send({ action: 'GET_CONFIG' })).hasApiKey, true);
  const m3Body = JSON.parse(providers.buildChatRequest(selected, [], { maxTokens: 256 }).init.body);
  assert.equal(m3Body.thinking.type, 'disabled');
  assert.equal(m3Body.max_completion_tokens, 256);

  for (const model of [flash, 'MiniMax-M4']) {
    const active = providers.getActiveConfig(providers.upsertProviderConfig(stored, 'minimax', { model }));
    for (const maxTokens of [256, 6000]) {
      const request = providers.buildChatRequest(active, [], { maxTokens });
      assert.equal(request.init.headers.Authorization, 'Bearer test-plan-credential');
      const body = JSON.parse(request.init.body);
      assert.equal(body.max_completion_tokens, Math.max(1024, maxTokens));
      assert.equal(body.reasoning_effort, 'low');
      assert.equal(body.model, model);
    }
  }

  const custom = providers.getActiveConfig({
    provider: 'custom',
    providerConfigs: { custom: { model: 'MiniMax-M3', baseUrl: 'https://example.invalid/v1' } }
  });
  assert.equal(custom.model, 'MiniMax-M3');
  const otherBody = JSON.parse(providers.buildChatRequest(custom, [], { maxTokens: 256 }).init.body);
  assert.equal(otherBody.max_tokens, 256);
  assert.equal(otherBody.reasoning_effort, undefined);

  const test = {
    action: 'TEST_API', provider: 'minimax', model: 'MiniMax-M3', planMode: 'tokenPlan',
    tokenPlanBaseUrl: knownApi, tokenPlanApiKey: 'test-plan-credential'
  };
  context.fetch = async (url, request) => {
    assert.equal(url, knownApi + '/chat/completions');
    assert.equal(JSON.parse(request.body).model, test.model);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'OK' } }] }) };
  };
  assert.equal((await send(test)).ok, true);
  context.fetch = async () => ({ ok: true, json: async () => ({
    choices: [{ message: { content: '', reasoning_content: 'thinking' } }]
  }) });
  assert.equal((await send(test)).ok, false);
  context.fetch = async () => ({ ok: true, status: 200, json: async () => ({
    base_resp: { status_code: 2049, status_msg: 'invalid api key: test-plan-credential' }
  }) });
  const invalid = await send(test);
  assert.equal(invalid.ok, false);
  assert.match(invalid.error, /2049/);
  assert.doesNotMatch(invalid.error, /test-plan-credential/);
  console.log('PASS: fresh install, migration, model selection, request limits, credential boundary, connection results');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
