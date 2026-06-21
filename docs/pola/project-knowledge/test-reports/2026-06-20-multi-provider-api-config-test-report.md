# 测试报告：多供应商 API Config 与 Token Plan

## 测试结论

Pass。已完成静态语法、diff 卫生、密钥关键词扫描和 provider 请求构建模拟验证。

## 已运行命令

| 命令 | 结果 | 说明 |
| --- | --- | --- |
| `node --check lib/provider-presets.js && node --check background/service_worker.js && node --check content/content.js && node --check options/options.js && node --check popup/popup.js` | 通过 | 检查新增/修改 JS 语法 |
| `git diff --check` | 通过 | 检查空白和 diff 卫生 |
| `rg -n "sk-[A-Za-z0-9_\\-]{12,}|tp-[A-Za-z0-9_\\-]{12,}|apiKey: 'sk|apiKey: \\\"sk|Authorization.*Bearer sk|cookie|private_key|BEGIN (RSA|OPENSSH|PRIVATE) KEY" -S . -g '!node_modules' -g '!dist' -g '!build'` | 通过 | 仅命中占位符和第三方库普通正则，无真实 Key |
| `node - <<'NODE' ... provider request simulation ... NODE` | 通过 | 验证阿里云、MiniMax、MiMo、GLM、Kimi、DeepSeek 的 URL、header、模型、Token Plan 分支 |
| `bash -n scripts/pack-extension.sh` | 通过 | 检查 Chrome 扩展打包脚本语法 |
| `bash scripts/pack-extension.sh` | 通过 | 生成 `release/artifacts/PolaTranslate-1.1.0.zip`；未设置 `CHROME_EXTENSION_KEY`，跳过 CRX |
| `node - <<'NODE' ... MiniMax migration simulation ... NODE` | 通过 | 验证旧 DashScope 顶层配置不会污染 MiniMax；MiniMax Token Plan 请求 URL、鉴权头和 token 参数正确 |
| `node - <<'NODE' ... MiniMax .io to .com migration simulation ... NODE` | 通过 | 验证旧 MiniMax `.io` 存储会迁移到 Pola 当前使用的 `.com` 端点 |
| `node --check content/content.js && node --check background/service_worker.js && node --check lib/provider-presets.js && git diff --check` | 通过 | 验证 X.com 翻译路径修复后的语法和 diff 卫生 |
| `node - <<'NODE' ... sanitizeTranslationText smoke ... NODE` | 通过 | 验证 `<think>...</think>` 推理内容会被剥离，译文正文保留 |
| `node - <<'NODE' ... strict retry smoke ... NODE` | 通过 | 验证中文目标下英文原样返回会触发严格重试，中文译文不会误触发 |
| `node - <<'NODE' ... replaceTextInNode nested span smoke ... NODE` | 通过 | 验证嵌套 span 文本节点替换译文后不会追加原英文子元素 |
| `node scripts/smoke-x-translation-utils.js` | 通过 | 模拟 X.com 嵌套 DOM，mock 翻译后无英文原句残留 |
| `node scripts/smoke-translation-output.js` | 通过 | 验证 `<think>` 清洗和严格重试判定 |
| `node --check scripts/smoke-minimax-live.js` | 通过 | 检查 MiniMax 真实样本 smoke 脚本语法 |
| `node scripts/smoke-minimax-live.js` | 通过 | 使用本机环境变量中的 MiniMax Key，对 X 文章典型句子做真实 API 翻译断言；不打印、不写入 Key |
| 密钥扫描脚本 | 通过 | 扫描本次改动文件，无真实 Key、私钥、Bearer 明文命中 |
| `bash -n scripts/pack-extension.sh` | 通过 | 检查打包脚本语法 |
| `bash scripts/pack-extension.sh` | 通过 | 生成 `release/artifacts/PolaTranslate-1.1.2.zip`；未设置 `CHROME_EXTENSION_KEY`，跳过 CRX |
| `node scripts/smoke-x-translation-utils.js` | 通过 | v1.1.3 补充：断言英文原样输出和面板级英文句子会被识别为残留 |
| `node scripts/smoke-minimax-live.js` | 通过 | v1.1.3 补充：MiniMax-M3 对 X 文章典型句子仍返回中文且 `englishResidue=false` |
| 密钥扫描脚本 | 通过 | v1.1.3 补充：本次改动文件无真实 Key、私钥、Bearer 明文命中 |
| `bash scripts/pack-extension.sh` | 通过 | v1.1.3 补充：生成 `release/artifacts/PolaTranslate-1.1.3.zip`；未设置 `CHROME_EXTENSION_KEY`，跳过 CRX |
| `node scripts/smoke-x-translation-utils.js` | 通过 | v1.1.5 补充：混合中文文本中的勾叉英文短句可被抽取为补翻片段 |
| `node scripts/smoke-minimax-live.js` | 通过 | v1.1.5 补充：MiniMax-M3 对勾叉短句真实翻译通过 |
| `node scripts/smoke-minimax-batch-live.js` | 通过 | v1.1.6 补充：截图同类技术短句批量翻译通过，技术 token 不误判 residue |
| `node --check lib/provider-presets.js && node --check lib/content-translation-utils.js && node --check background/service_worker.js && node --check content/content.js && node --check options/options.js && node --check popup/popup.js && node --check scripts/smoke-x-translation-utils.js && node --check scripts/smoke-translation-output.js && node --check scripts/smoke-minimax-live.js && node --check scripts/smoke-minimax-batch-live.js` | 通过 | git 提交前全量 JS 语法检查 |
| `node scripts/smoke-minimax-live.js` | 通过 | git 提交前真实 MiniMax 单段翻译回归 |
| `node scripts/smoke-minimax-batch-live.js` | 通过 | git 提交前真实 MiniMax 批量翻译回归 |
| 密钥扫描脚本 | 通过 | git 提交前扫描本次改动文件，无真实 Key、私钥、Bearer 明文命中 |

## Provider 模拟结果摘要

- 阿里云：`Authorization` + `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`
- MiniMax：`Authorization` + `https://api.minimaxi.com/v1/chat/completions` + `max_completion_tokens`
- MiMo：`api-key` + `https://api.xiaomimimo.com/v1/chat/completions` + `max_completion_tokens`
- GLM：`Authorization` + `https://api.z.ai/api/paas/v4/chat/completions`
- Kimi：`Authorization` + `https://api.moonshot.ai/v1/chat/completions`
- DeepSeek：`Authorization` + `https://api.deepseek.com/chat/completions`
- MiMo Token Plan：`api-key` + `https://token-plan-cn.xiaomimimo.com/v1/chat/completions`
- MiniMax Token Plan：`Authorization` + `https://api.minimaxi.com/v1/chat/completions` + `max_completion_tokens`

## 真实 MiniMax 样本结果

- `The Backpressure Loop Pattern for Coding Agents` → `编码代理的背压回路模式`
- `Coding agents made code generation faster. They did not make code validation faster.` → `编码智能体加快了代码生成的速度，却并未加快代码验证的速度。`
- `>>That is the bottleneck <<` → `>>这就是瓶颈所在<<`
- `× The human checks the build.` → `× 人工检查构建。`
- `The better question is:` → `更好的问题是：`

以上结果均满足中文输出断言，且 `englishResidue=false`。

## 未覆盖项

- 未使用用户在聊天中提供的 Key；真实 API smoke 仅读取本机环境变量，不打印、不写入 Key。
- 未直接控制用户当前 Chrome 扩展运行态。修复后仍需用户在 `chrome://extensions/` 重新加载扩展，并在目标 X 文章页重新触发翻译验证。
