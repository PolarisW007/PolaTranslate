# 开发日志：多供应商 API Config 与 Token Plan

## 目标

将 PolaTranslate 从阿里云单一默认配置升级为多供应商 OpenAI-compatible 配置，支持 MiniMax、MiMo、GLM、Kimi、DeepSeek，并支持标准 API / Token Plan 两套调用配置。

## 风险判定

P2。涉及外部 AI API、用户密钥、本地配置迁移和翻译主流程。已执行安全检查，不涉及生产部署、数据库、服务重启或云资源变更。

## 变更点

- 新增 `lib/provider-presets.js`：集中维护供应商预设、配置迁移、active config 解析、Chat Completions URL/header/body 构建。
- 更新 `background/service_worker.js` 和 `content/content.js`：移除硬编码默认 Key，统一使用 provider builder 调用外部 API。
- 更新 `options/options.html/js/css`：新增供应商选择、标准 API / Token Plan 切换、Token Plan Key 和 Base URL 配置。
- 更新 `popup/popup.html/js`：展示当前供应商和 Key 状态。
- 更新 `manifest.json`：content scripts 提前加载 provider presets。
- 更新 `README.md`、`PRD.md` 和 Pola 项目知识库：记录多供应商配置、安全约束、架构方案和测试证据。
- 新增 `scripts/pack-extension.sh`：生成 Chrome 扩展 ZIP，支持通过 `CHROME_EXTENSION_KEY` 生成签名 CRX。
- 新增 `release/update-manifest.xml.template` 和 release runbook：记录本地重新加载、打包发布、私有自动更新、回滚步骤。
- 将 `manifest.json` 版本提升到 `1.1.0`。

## 不影响功能使用的验证路径

- 旧入口保持：popup 开始翻译、右键菜单翻译页面、右键菜单翻译选中文字、`Alt+T` 快捷键。
- 旧配置兼容：历史 top-level `apiKey/baseUrl/model` 会迁移为当前供应商配置；目标语言、风格、自定义 Prompt、分栏比例、高亮设置保持原字段。
- 旧 API 调用形态保持：仍使用 OpenAI-compatible `/chat/completions` 的 `messages` 请求结构和 `choices[0].message.content` / streaming delta 响应解析。
- 登录态、历史记录、下载/上传：本项目未实现相关功能，本次不改动。

## 验证

- `node --check lib/provider-presets.js && node --check background/service_worker.js && node --check content/content.js && node --check options/options.js && node --check popup/popup.js`：通过。
- `git diff --check`：通过。
- 密钥关键词扫描：通过，仅命中占位符和第三方库普通正则。
- provider 请求构建模拟：通过，覆盖阿里云、MiniMax、MiMo、GLM、Kimi、DeepSeek 和 MiMo Token Plan。
- `bash -n scripts/pack-extension.sh`：通过。
- `bash scripts/pack-extension.sh`：通过，生成 `release/artifacts/PolaTranslate-1.1.0.zip`；未提供签名私钥，CRX 生成按预期跳过。

## 2026-06-21 补充排查

### 用户反馈

用户在 MiniMax Token Plan 下测试连接，页面返回 `invalid api key (2049)`，截图显示 MiniMax 供应商下标准 API 端点仍残留阿里云 DashScope 地址。

### 修复

- 修复旧顶层 `apiKey/baseUrl/model` 迁移逻辑：旧配置只迁移到阿里云，不再污染 MiniMax 等其他供应商。
- 非阿里云供应商如果检测到标准 Base URL 误带 DashScope 默认地址，会自动恢复为该供应商默认 Base URL。
- MiniMax 返回 `2049` 时，错误信息补充说明：该错误表示 Key 无效或未激活；`sk-cp` 开头的 Coding/Token Plan Key 需要确认是否开通 Chat Completions/OpenAI-compatible 文本模型权限，且不能与开放平台普通 API Key 混用。
- 继续排查后发现本机现有 Pola 项目使用 `https://api.minimaxi.com/v1`，并有 MiniMax-M3 真实 smoke 通过记录；插件 MiniMax 预设从 `https://api.minimax.io/v1` 调整为 `https://api.minimaxi.com/v1`，旧存储中的 `.io` MiniMax 端点会自动迁移到 `.com`。
- 设置页新增 MiniMax Base URL 提示：Pola 默认使用 `.com` 域名，国际站 Key 可手动改回 `.io`。

## 2026-06-21 X.com 页面翻译排查

### 用户反馈

用户在 X 文章页触发翻译，右侧面板显示 `DONE`，但正文仍为英文，疑似没有翻译。

### 根因

- `content/content.js` 的页面翻译路径直接从 content script 调用供应商 API，可能在 X.com 等页面受 CORS 限制失败。
- 单段翻译失败时仅给节点加 `title`，最终状态仍无条件显示 `DONE`，导致“全部失败但看起来完成”。

### 修复

- 页面翻译改为通过 `chrome.runtime.sendMessage({ action: 'TRANSLATE_TEXT' })` 委托 `background/service_worker.js` 调用供应商 API，复用已有的后台 CORS 规避路径。
- 翻译循环新增成功、失败、原文未变化计数；全部失败时显示 `FAILED x/y` 并弹出首个错误，部分失败显示 `PARTIAL`，不再把失败伪装成完成。

## 2026-06-21 MiniMax-M3 推理内容泄漏排查

### 用户反馈

X 文章页已能请求 MiniMax，但右侧译文夹杂 `<think>...</think>` 推理内容，且部分英文原文未翻译。

### 根因

MiniMax-M3 会在普通 `message.content` 中返回思考片段；原后台逻辑直接把 `choices[0].message.content` 写回页面，没有清洗 `<think>`，系统提示词也没有明确禁止推理内容和英文原文保留。

### 修复

- `background/service_worker.js` 新增 `sanitizeTranslationText()`，统一移除 `<think>...</think>`、`<thinking>...</thinking>` 和常见 reasoning 前缀。
- 非流式 `TRANSLATE_TEXT` 返回前统一清洗内容，空结果返回 `EMPTY_TRANSLATION`。
- 系统提示词增强：要求翻译完整输入、只输出目标语言译文、不得输出解释/推理/`<think>`，并保留换行、项目符号、emoji、数字和链接结构。
- content script 删除不再使用的本地 prompt/error helper，避免两套规则漂移。

## 2026-06-21 MiniMax-M3 英文残留排查

### 用户反馈

右侧不再出现 `<think>`，但多个正文短句仍保持英文，例如 `A coding agent is a fast producer.`、`The better question is:`。

### 根因

MiniMax-M3 对短句、项目符号、英文技术表达倾向于保留原文；原逻辑只清洗推理内容，没有检测“输出仍基本是英文”的失败形态。

### 修复

- 用户消息改为显式 `<source>...</source>` 翻译任务，要求只返回目标语言译文。
- 系统提示词新增“即使以 ✓/✕/数字/项目符号开头，也必须翻译”的规则。
- 中文目标下新增严格重试：若输出与原文基本一致、无中文且英文明显，或英文占比过高，会自动用更强提示和 `temperature: 0` 重试一次。
- MiniMax 模型选项新增 `MiniMax-M2.7`、`MiniMax-M2.5`，便于在 M3 翻译质量不稳定时手动切换。

## 2026-06-21 X.com 嵌套 span 英文重复排查

### 用户反馈

强提示和重试后，右侧仍出现“中文标题 + 英文原句”或大段英文残留。

### 根因

`replaceTextInNode()` 为了保留子元素，会在 `node.textContent = translatedText` 后把原来的 child elements 追加回节点。X.com 正文大量用嵌套 `span` 承载文本，因此译文写入后，原英文 span 又被追加回来，造成看似未翻译或中英重复。

### 修复

- 翻译面板使用克隆 DOM，不需要保留 X 的文本 span。对普通文本节点直接替换为纯译文。
- 仅对 `img/svg/video/audio/canvas/iframe` 这类内联媒体元素保留子元素。
- 版本号提升到 `1.1.1`，便于 Chrome 扩展页确认已加载新版本。

## 2026-06-21 本地 X.com 翻译测试 harness

### 目标

建立不依赖真实 API Key 的本地自动化验证，覆盖 X.com 常见的嵌套 `span` / `div[dir=auto]` 文本结构。

### 变更

- 新增 `lib/content-translation-utils.js`，将可翻译节点识别和文本替换逻辑从 content script 抽出，供浏览器和 Node smoke 共用。
- 新增 `scripts/smoke-x-translation-utils.js`：模拟 X 文章 DOM，mock 中文译文，断言替换后没有英文原句残留。
- 新增 `scripts/smoke-translation-output.js`：验证 `<think>` 清洗、中文目标下英文原样输出触发严格重试。
- content toolbar 显示 `v1.1.2`，便于截图确认 Chrome 已加载新版本。
- 版本号提升到 `1.1.2`。

### 安全处理

- 用户在聊天中提供了真实形态 Key；本次未将该 Key 写入命令、文件或文档。
- 建议用户在 MiniMax 控制台轮换该 Key。

## 2026-06-21 MiniMax 真实样本翻译 smoke 与残留诊断

### 用户反馈

用户加载 `v1.1.2` 后，在 X 文章页右侧仍看到英文正文，状态仍显示 `DONE 中文 ✓`，说明插件还会把“模型返回英文原文”误判为成功。

### 根因

- 本地 DOM smoke 已证明 X.com 文本节点识别和替换逻辑可以把样例节点替换为中文。
- 真实 MiniMax smoke 初次运行暴露出测试脚本把 Token Plan 模式写成 `token`，而配置层只识别 `tokenPlan`，容易导致最终请求未带入 Token Plan Key。
- 浏览器运行时仍缺少可见的英文残留诊断：只要后台返回非空字符串，content script 就会按成功统计。

### 修复

- `lib/provider-presets.js` 新增 plan mode 兼容归一化，兼容 `tokenPlan`、`token`、`token_plan`、`token-plan`，最终统一为 `tokenPlan`。
- `background/service_worker.js` 的非流式翻译返回 `meta`，记录是否严格重试、是否仍有英文残留、供应商、模型和输入/输出片段。
- 严格重试后仍检测到英文残留时，后台返回 `ENGLISH_RESIDUE_AFTER_RETRY`，不再把英文原文当成功译文。
- `content/content.js` 增加 `RESIDUE`、`FAILED`、`PARTIAL`、`NO CHANGE` 状态分支，并在 toast 中展示首个调试片段。
- 新增 `scripts/smoke-minimax-live.js`：从本机环境变量读取 MiniMax Key，不落盘、不打印 Key，用 X 文章典型句子做真实翻译断言。

### 验证

- `node scripts/smoke-minimax-live.js`：通过。使用 MiniMax-M3 与 `https://api.minimaxi.com/v1`，标题、正文、符号行、短句均返回中文且 `englishResidue=false`。
- `node scripts/smoke-x-translation-utils.js`：通过。
- `node scripts/smoke-translation-output.js`：通过。
- `node --check scripts/smoke-minimax-live.js`：通过。

## 2026-06-21 v1.1.3 面板最终文本残留门禁

### 用户反馈

用户确认 Chrome 已加载 `v1.1.2`，但 X 文章页右侧仍显示完整英文正文，同时状态仍为 `DONE 中文 ✓`。

### 根因判断

该截图说明仅检查单段 API 返回值仍不够；真实页面可能存在“可见文本未被节点选择器覆盖”或“DOM 写回后仍有可见英文残留”的情况。只要最终面板文本仍有明显英文句子，就不应该显示 `DONE`。

### 修复

- `content/content.js` 在每个节点写回后读取实际 DOM 文本，按实际内容判断未变化和英文残留。
- 翻译完成后额外扫描整个右侧面板文本；若仍出现明显英文句子，最终状态显示 `RESIDUE`，不再显示 `DONE`。
- `lib/content-translation-utils.js` 新增 `hasEnglishResidue()` 和 `looksLikeEnglishSentence()`，供浏览器运行时和 Node smoke 共用。
- `scripts/smoke-x-translation-utils.js` 增加英文残留识别断言。
- 版本号提升到 `1.1.3`，便于用户确认 Chrome 已加载最新代码。

### 验证

- `node --check lib/provider-presets.js && node --check lib/content-translation-utils.js && node --check background/service_worker.js && node --check content/content.js && node --check options/options.js && node --check popup/popup.js && node --check scripts/smoke-x-translation-utils.js && node --check scripts/smoke-translation-output.js && node --check scripts/smoke-minimax-live.js`：通过。
- `node scripts/smoke-x-translation-utils.js`：通过，包含最终英文残留识别断言。
- `node scripts/smoke-translation-output.js`：通过。
- `node scripts/smoke-minimax-live.js`：通过。
- `git diff --check`：通过。

## 2026-06-21 v1.1.4 X.com 自动补翻

### 用户反馈

用户明确要求修成“能翻译成中文并正常显示”，而不是只反馈失败状态。

### 根因

X.com 文章页大量文本使用 `dir="auto"` 的 `div/span`，不一定带 `lang` 属性。旧的节点选择器覆盖了 `[lang][dir="auto"]` 和 `data-testid="tweetText"`，但对无 `lang` 的可见标题/正文块覆盖不足。仅做残留检测只能暴露失败，不能修复显示。

### 修复

- `lib/content-translation-utils.js` 将选择器扩展到 `[dir="auto"]`，并对 `tweetText` 整块翻译，避免父子 span 重复翻译互相覆盖。
- `content/content.js` 增加二次补翻：第一轮翻译后若右侧面板仍有英文句子，自动定位残留英文元素，再调用翻译并写回。
- 只有二次补翻后仍有英文残留，才显示 `RESIDUE`。
- 版本号提升到 `1.1.4`。

### 验证

- `node scripts/smoke-x-translation-utils.js`：通过，模拟无 `lang` 的 X.com `dir="auto"` 结构仍能抓取并替换为中文。
- `node scripts/smoke-translation-output.js`：通过。
- `node scripts/smoke-minimax-live.js`：通过，MiniMax-M3 真实样本仍返回中文。
- `node --check ...` 全量 JS 语法检查：通过。
- `git diff --check`：通过。

## 2026-06-21 v1.1.5 进度计数、短句补翻与速度优化

### 用户反馈

用户反馈：

- 进度显示出现 `49/20`，数字明显不合理。
- 部分勾叉短句、问题短句仍未翻译。
- 翻译速度慢。

### 根因

- 补翻次数被加进 `successCount`，但分母仍是原始节点数，导致状态出现 `49/20`。
- 混合文本节点中同时存在中文译文和英文残留时，旧检测会因中文占比高而漏掉英文短句。
- `✓/×/✕` 开头短句存在模型偶发空输出或保留原文的情况。
- 主翻译流程逐段串行请求，页面文本块多时等待时间明显。

### 修复

- 进度和最终状态统一以原始节点数为分母，补翻次数只作为附加信息，不再进入 `x/y`。
- 主翻译改为最多 4 路并发，降低 20 段以上页面的总等待时间。
- `lib/content-translation-utils.js` 新增句子/行级英文残留抽取，用于从“中文+英文混合文本节点”里定位未翻译短句。
- 补翻逻辑改为只翻译英文残留片段并替换回原文本，避免整块重翻仍保留部分英文。
- `background/service_worker.js` 对 `✓/×/✕/x` 开头句子增加 marker 保护：翻译正文后把符号前缀拼回，提升短句稳定性。
- 版本号提升到 `1.1.5`。

### 验证

- `node scripts/smoke-x-translation-utils.js`：通过，覆盖混合文本中勾叉英文短句残留抽取。
- `node scripts/smoke-translation-output.js`：通过。
- `node scripts/smoke-minimax-live.js`：通过，新增 `✓ A coding agent is a fast producer.` 与 `× A human reviewer is a slow consumer.` 真实 MiniMax 样本断言。
- 全量 JS 语法检查：通过。
- `git diff --check`：通过。

## 2026-06-21 v1.1.6 批量段落翻译与技术 token 残留修复

### 用户反馈

用户参考沉浸式翻译，指出当前仍有大量技术短句未翻译，且速度仍不理想。

### 参考结论

Chrome Web Store 公开说明中，沉浸式翻译强调智能识别网页主内容区域，并以段落作为最小单位保留上下文。当前插件继续逐段小请求会导致上下文不足、速度慢、短句漏翻。

### 修复

- `background/service_worker.js` 新增 `TRANSLATE_BATCH_TEXTS` 批量接口，一次请求翻译多个文本块，并要求模型返回 JSON。
- 批量接口失败时自动降级到单段翻译；单个批量结果为空或仍有英文残留时，content script 自动对该项单段强翻。
- `content/content.js` 主流程改为每批 6 段、最多 2 个批次并发，减少 API 往返次数。
- 残留检测新增技术 token 白名单：文件路径、API 路径、URL、全大写缩写、camelCase 等可以保留，不再把 `auth/session.test.ts`、`/dashboard` 误判为未翻译。
- 新增 `scripts/smoke-minimax-batch-live.js`，覆盖截图中的技术短句、规则短句和传感器短句。
- 版本号提升到 `1.1.6`。

### 验证

- `node scripts/smoke-minimax-batch-live.js`：通过，9 个截图同类文本批量翻译约 6.8 秒完成，均返回中文且 `englishResidue=false`。
- `node scripts/smoke-minimax-live.js`：通过。
- `node scripts/smoke-x-translation-utils.js`：通过。
- `node scripts/smoke-translation-output.js`：通过。
- 全量 JS 语法检查：通过。

## 2026-06-21 使用说明与 git 收尾

### 目标

用户确认 `v1.1.6` 版本效果可接受，要求提交 git，并补充使用说明。

### 变更

- `README.md` 新增使用说明：
  - 首次配置步骤。
  - MiniMax Token Plan 推荐配置。
  - 页面翻译状态解释。
  - 本地版本更新方式。
  - 打包安装方式。
  - 常见问题排查。

### 验证计划

- 提交前运行全量 JS 语法检查。
- 运行 X.com DOM smoke、MiniMax 单段真实 smoke、MiniMax 批量真实 smoke。
- 运行 `git diff --check`。
- 运行密钥扫描，确认没有真实 Key、私钥、Bearer 明文进入提交。

### AI 表格同步

本次为本地 Chrome 扩展开发收尾，当前会话未连接钉钉文档/AI 表格同步上下文；已在本地 devlog 记录该同步限制。

## 安全结论

- 已移除源码中硬编码的真实形态默认 API Key。
- 不打印、不提交用户 Key。
- Token Plan Key 与标准 Key 均仅通过 `chrome.storage.local` 保存。

## 未提交原因

用户尚未要求 commit / push，本次仅完成工作区改动和验证记录。
