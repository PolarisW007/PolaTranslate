(function initPolaProviderPresets(global) {
  const DEFAULT_PROVIDER = 'minimax';
  const LEGACY_DEFAULT_PROVIDER = 'aliyun';
  const SETTINGS_VERSION = 1;
  const STANDARD_PLAN = 'standard';
  const TOKEN_PLAN = 'tokenPlan';
  const LEGACY_MINIMAX_MODELS = new Set([
    'MiniMax-M3', 'MiniMax-M3.1-Flash-Preview', 'MiniMax-M2.7', 'MiniMax-M2.7-highspeed',
    'MiniMax-M2.5', 'MiniMax-M2.5-highspeed', 'MiniMax-M2.1', 'MiniMax-M2.1-highspeed',
    'MiniMax-M2', 'MiniMax-Text-01'
  ]);

  const PROVIDERS = {
    aliyun: {
      id: 'aliyun',
      label: '阿里云 DashScope',
      docsUrl: 'https://dashscope.aliyun.com',
      authType: 'bearer',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      tokenPlanBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
      models: ['qwen-plus', 'qwen-max', 'qwen-turbo']
    },
    minimax: {
      id: 'minimax',
      label: 'MiniMax',
      docsUrl: 'https://platform.minimax.cn/docs/api-reference/text-openai-api',
      authType: 'bearer',
      tokenParam: 'max_completion_tokens',
      baseUrl: 'https://api.minimaxi.com/v1',
      tokenPlanBaseUrl: 'https://api.minimaxi.com/v1',
      model: 'MiniMax-M3.1-Flash',
      models: ['MiniMax-M3.1-Flash', 'MiniMax-M4', 'MiniMax-M3']
    },
    mimo: {
      id: 'mimo',
      label: 'Xiaomi MiMo',
      docsUrl: 'https://mimo.mi.com/docs/en-US/quick-start/summary/first-api-call',
      authType: 'api-key',
      tokenParam: 'max_completion_tokens',
      baseUrl: 'https://api.xiaomimimo.com/v1',
      tokenPlanBaseUrl: 'https://token-plan-cn.xiaomimimo.com/v1',
      model: 'mimo-v2.5-pro',
      models: ['mimo-v2.5-pro', 'mimo-v2-flash']
    },
    glm: {
      id: 'glm',
      label: 'GLM / Z.AI',
      docsUrl: 'https://docs.z.ai/guides/overview/quick-start',
      authType: 'bearer',
      baseUrl: 'https://api.z.ai/api/paas/v4',
      tokenPlanBaseUrl: 'https://api.z.ai/api/coding/paas/v4',
      model: 'glm-5.2',
      models: ['glm-5.2', 'glm-4.7', 'glm-4.6']
    },
    kimi: {
      id: 'kimi',
      label: 'Kimi / Moonshot',
      docsUrl: 'https://platform.kimi.ai/docs/api/overview',
      authType: 'bearer',
      baseUrl: 'https://api.moonshot.ai/v1',
      tokenPlanBaseUrl: 'https://api.moonshot.ai/v1',
      model: 'kimi-k2-0905-preview',
      models: ['kimi-k2-0905-preview', 'moonshot-v1-8k', 'moonshot-v1-32k']
    },
    deepseek: {
      id: 'deepseek',
      label: 'DeepSeek',
      docsUrl: 'https://api-docs.deepseek.com/',
      authType: 'bearer',
      baseUrl: 'https://api.deepseek.com',
      tokenPlanBaseUrl: 'https://api.deepseek.com',
      model: 'deepseek-v4-flash',
      models: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner']
    },
    custom: {
      id: 'custom',
      label: '自定义 OpenAI-compatible',
      docsUrl: '',
      authType: 'bearer',
      baseUrl: '',
      tokenPlanBaseUrl: '',
      model: '',
      models: []
    }
  };

  const DEFAULTS = {
    settingsVersion: SETTINGS_VERSION,
    provider: DEFAULT_PROVIDER,
    providerConfigs: {},
    apiKey: '',
    baseUrl: PROVIDERS[DEFAULT_PROVIDER].baseUrl,
    model: PROVIDERS[DEFAULT_PROVIDER].model,
    planMode: TOKEN_PLAN,
    tokenPlanApiKey: '',
    tokenPlanBaseUrl: PROVIDERS[DEFAULT_PROVIDER].tokenPlanBaseUrl,
    targetLang: '中文',
    style: 'formal',
    customPrompt: '',
    highlightEnabled: true,
    splitRatio: 50
  };

  function getProvider(providerId) {
    return Object.hasOwn(PROVIDERS, providerId) ? PROVIDERS[providerId] : PROVIDERS[DEFAULT_PROVIDER];
  }

  function defaultProviderConfig(providerId) {
    const provider = getProvider(providerId);
    return {
      apiKey: '',
      baseUrl: provider.baseUrl,
      model: provider.model,
      planMode: provider.id === DEFAULT_PROVIDER ? TOKEN_PLAN : STANDARD_PLAN,
      tokenPlanApiKey: '',
      tokenPlanBaseUrl: provider.tokenPlanBaseUrl || provider.baseUrl
    };
  }

  function normalizePlanMode(planMode) {
    return [TOKEN_PLAN, 'token', 'token_plan', 'token-plan'].includes(planMode)
      ? TOKEN_PLAN
      : STANDARD_PLAN;
  }

  function normalizeSettings(raw = {}) {
    const config = Object.assign({}, DEFAULTS, raw);
    const providerConfigs = Object.assign({}, raw.providerConfigs);
    const hasLegacyFields = Boolean(raw.apiKey || raw.baseUrl || raw.model || raw.planMode
      || raw.tokenPlanBaseUrl || raw.tokenPlanApiKey);
    // Older flat settings had no provider field and belonged to DashScope.
    const legacyFlat = !raw.settingsVersion && Object.keys(providerConfigs).length === 0 && hasLegacyFields;
    const providerId = getProvider(raw.provider || (legacyFlat ? LEGACY_DEFAULT_PROVIDER : DEFAULT_PROVIDER)).id;

    if (legacyFlat) {
      const defaults = defaultProviderConfig(providerId);
      providerConfigs[providerId] = {
        apiKey: raw.apiKey || '',
        baseUrl: raw.baseUrl || defaults.baseUrl,
        model: raw.model || defaults.model,
        planMode: raw.planMode || (raw.tokenPlanApiKey && !raw.apiKey ? TOKEN_PLAN : STANDARD_PLAN),
        tokenPlanApiKey: raw.tokenPlanApiKey || '',
        tokenPlanBaseUrl: raw.tokenPlanBaseUrl || defaults.tokenPlanBaseUrl
      };
    }

    const minimaxConfig = providerConfigs.minimax;
    if (raw.settingsVersion !== SETTINGS_VERSION && LEGACY_MINIMAX_MODELS.has(minimaxConfig?.model)) {
      providerConfigs.minimax = { ...minimaxConfig, model: PROVIDERS.minimax.model };
      if (providerId === 'minimax') config.model = PROVIDERS.minimax.model;
    }

    return Object.assign(config, {
      settingsVersion: SETTINGS_VERSION,
      provider: providerId,
      providerConfigs
    });
  }

  function getProviderConfig(settings, providerId = settings.provider) {
    const normalized = normalizeSettings(settings);
    const provider = getProvider(providerId);
    const storedConfig = normalized.providerConfigs[provider.id] || {};
    const config = Object.assign(defaultProviderConfig(provider.id), storedConfig);
    const inferredPlan = storedConfig.apiKey && !storedConfig.tokenPlanApiKey
      ? STANDARD_PLAN
      : config.planMode;
    config.planMode = normalizePlanMode(storedConfig.planMode || inferredPlan);

    return config;
  }

  function getActiveConfig(settings) {
    const normalized = normalizeSettings(settings);
    const provider = getProvider(normalized.provider);
    const providerConfig = getProviderConfig(normalized, provider.id);
    const planMode = normalizePlanMode(providerConfig.planMode);
    const apiKey = planMode === TOKEN_PLAN ? providerConfig.tokenPlanApiKey : providerConfig.apiKey;
    const baseUrl = planMode === TOKEN_PLAN ? providerConfig.tokenPlanBaseUrl : providerConfig.baseUrl;

    return Object.assign({}, normalized, providerConfig, {
      provider: provider.id,
      providerLabel: provider.label,
      authType: provider.authType,
      tokenParam: provider.tokenParam || 'max_tokens',
      docsUrl: provider.docsUrl,
      planMode,
      apiKey: apiKey || '',
      baseUrl: baseUrl || provider.baseUrl,
      model: providerConfig.model || provider.model
    });
  }

  function upsertProviderConfig(settings, providerId, values) {
    const normalized = normalizeSettings(settings);
    const current = getProviderConfig(normalized, providerId);
    const providerConfigs = Object.assign({}, normalized.providerConfigs, {
      [providerId]: Object.assign({}, current, values)
    });
    const active = getActiveConfig(Object.assign({}, normalized, {
      provider: providerId,
      providerConfigs
    }));

    return Object.assign({}, normalized, {
      provider: providerId,
      providerConfigs,
      apiKey: active.apiKey,
      baseUrl: active.baseUrl,
      model: active.model,
      planMode: active.planMode,
      tokenPlanApiKey: providerConfigs[providerId].tokenPlanApiKey || '',
      tokenPlanBaseUrl: providerConfigs[providerId].tokenPlanBaseUrl || ''
    });
  }

  function buildApiUrl(baseUrl) {
    const clean = String(baseUrl || '').replace(/\/+$/, '');
    return `${clean}/chat/completions`;
  }

  function buildHeaders(activeConfig) {
    const headers = { 'Content-Type': 'application/json' };
    if (activeConfig.authType === 'api-key') {
      headers['api-key'] = activeConfig.apiKey;
    } else {
      headers.Authorization = `Bearer ${activeConfig.apiKey}`;
    }
    return headers;
  }

  function buildChatRequest(activeConfig, messages, options = {}) {
    const body = Object.assign({
      model: activeConfig.model,
      messages,
      stream: Boolean(options.stream)
    }, options.extraBody || {});

    if (options.maxTokens) {
      body[activeConfig.tokenParam || 'max_tokens'] = options.maxTokens;
    }
    if (activeConfig.provider === 'minimax' && activeConfig.model === 'MiniMax-M3') {
      body.thinking = { type: 'disabled' };
    }
    if (activeConfig.provider === 'minimax' && ['MiniMax-M3.1-Flash', 'MiniMax-M4'].includes(activeConfig.model)) {
      // These models spend completion tokens on thinking even for short requests.
      body.reasoning_effort = 'low';
      const tokenParam = activeConfig.tokenParam || 'max_tokens';
      body[tokenParam] = Math.max(1024, Number(body[tokenParam]) || 1024);
    }

    return {
      url: buildApiUrl(activeConfig.baseUrl),
      init: {
        method: 'POST',
        headers: buildHeaders(activeConfig),
        body: JSON.stringify(body)
      }
    };
  }

  global.PolaProviders = {
    DEFAULT_PROVIDER,
    STANDARD_PLAN,
    TOKEN_PLAN,
    PROVIDERS,
    DEFAULTS,
    getProvider,
    defaultProviderConfig,
    normalizeSettings,
    getProviderConfig,
    getActiveConfig,
    upsertProviderConfig,
    buildApiUrl,
    buildHeaders,
    buildChatRequest
  };
})(globalThis);
