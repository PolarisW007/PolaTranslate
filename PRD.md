# 需求文档：PolaTranslate - Chrome 网页对照翻译插件

## 一、市场调研总结

### 主流竞品分析

| 插件名称 | 翻译方式 | 分栏/对照模式 | 自定义AI | 月活用户 | 评分 |
|--------|---------|------------|---------|---------|-----|
| **沉浸式翻译** | 双语段落对照（原文+译文嵌入） | 不支持真正分栏 | 支持多引擎 | 300万+ | 4.8 |
| **Paralate** | 左右分栏，滚动同步，句子颜色映射 | ✅ 真正分栏 | 不可自定义 | 小众 | 4.5 |
| **Side-by-Side Translation** | 左右分栏显示 | ✅ 真正分栏 | 不可自定义 | 1000+ | 4.4 |
| **DeepL** | 页面整体替换翻译 | ❌ | ❌ | 大量 | 4.2 |
| **Google翻译** | 整页替换 | ❌ | ❌ | 极大 | 3.5 |

### 市场空白与机会点

1. **能真正分栏显示的插件极少**，Paralate 是最接近的，但不支持自定义 AI 引擎
2. **支持接入自己 AI 的插件**（如沉浸式翻译）都是段落嵌入式，而非分栏
3. **Qwen 系列模型接入**在现有插件中完全空白
4. **颜色句子映射 + 滚动同步**是 Paralate 的核心差异化，值得借鉴

---

## 二、产品定位

**PolaTranslate**：支持多家 OpenAI-compatible 模型供应商的 Chrome 网页左右分栏对照翻译插件

- **目标用户**：研究人员、语言学习者、需要阅读大量外语资料的专业人士
- **核心差异**：分栏显示 + 接入用户自己的模型供应商 API Key，完全私有化

---

## 三、功能需求

### 3.1 核心功能

#### F1. 左右分栏翻译（核心）
- 触发翻译后，页面分为左右两栏：**左栏保留原文**，**右栏显示译文**
- 两栏宽度比例默认 50:50，支持拖拽调整
- 两栏**同步滚动**，始终保持对齐
- 对应段落用**相同颜色高亮**标记，鼠标悬停时高亮对应段落

#### F2. 智能内容提取
- 自动识别页面**主内容区域**（正文、文章），过滤导航栏/广告/页脚
- 支持主流内容网站：Medium、Wikipedia、GitHub、arxiv、新闻网站等
- 保留原始格式：标题层级、粗体、代码块、列表

#### F3. 多供应商 API 接入
- 用户在插件设置页选择供应商并输入自己的 **API Key**
- 支持阿里云 DashScope、MiniMax、Xiaomi MiMo、GLM / Z.AI、Kimi / Moonshot、DeepSeek、自定义 OpenAI-compatible 端点
- 支持标准 API 与 Token Plan 两类调用计划；Token Plan 可配置专用 Base URL 和专用 Key
- 支持流式输出（Streaming），实现逐段翻译渐入效果

#### F4. 翻译语言配置
- 目标语言默认中文，可在设置中切换（中/英/日/韩/法/德/西 等）
- 支持自定义翻译提示词（system prompt）

### 3.2 交互功能

#### F5. 触发方式
- **工具栏图标点击**：一键触发/关闭分栏翻译
- **右键菜单**：右键页面 → "用 PolaTranslate 翻译此页"
- **快捷键**：`Alt+T` 触发/关闭翻译

#### F6. 翻译进度与状态
- 翻译时显示进度条（逐段翻译，实时展示）
- 支持**取消翻译**
- 错误提示（API Key 无效、网络错误等）

#### F7. 段落选择翻译
- 支持鼠标选中任意文字 → 弹出"翻译选中内容"按钮 → 在气泡框中显示翻译结果

### 3.3 设置与配置

#### F8. 设置页面
- API Key 输入与验证
- 目标翻译语言选择
- 翻译风格（正式/口语/学术）
- 分栏宽度默认比例
- 是否开启同步高亮

---

## 四、技术方案

### 4.1 技术栈

| 模块 | 技术选型 | 说明 |
|-----|---------|-----|
| 插件框架 | Chrome Extension Manifest V3 | 最新标准，长期支持 |
| 前端 | 原生 JS + CSS（无框架依赖） | 轻量，避免打包复杂度 |
| AI 调用 | OpenAI 兼容 REST API | 多供应商 Chat Completions |
| 内容提取 | Mozilla Readability.js | 同 Firefox Reader Mode |
| 存储 | Chrome Storage API | 保存 API Key、设置项 |

### 4.2 插件目录结构

```
PolaTranslatePlugin/
├── manifest.json           # MV3 配置
├── background/
│   └── service_worker.js   # 后台服务，处理API请求（避免CORS）
├── content/
│   ├── content.js          # 注入到页面，处理DOM分栏
│   ├── extractor.js        # Readability 内容提取
│   └── content.css         # 分栏样式
├── popup/
│   ├── popup.html          # 工具栏弹窗
│   ├── popup.js
│   └── popup.css
├── options/
│   ├── options.html        # 设置页面
│   ├── options.js
│   └── options.css
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── lib/
    └── Readability.js      # Mozilla 内容提取库
```

### 4.3 核心流程

```
用户点击翻译
    → content.js 提取页面正文（Readability）
    → 按段落分块（每块约 500 token）
    → 发送到 background service_worker
    → service_worker 或 content 调用当前供应商 Chat Completions API（流式）
    → 逐段返回译文到 content.js
    → content.js 渲染右侧分栏，同步高亮
```

### 4.4 分栏实现方案
- 用 CSS `display: flex` 将 `<body>` 内容包裹进左右两个容器
- 左栏：原始 DOM 克隆（只读）
- 右栏：动态渲染译文 DOM
- 滚动同步：监听两侧 `scroll` 事件，按比例映射

---

## 五、非功能需求

- **隐私**：API Key 仅存于本地 `chrome.storage.local`，不经过任何第三方服务器
- **性能**：分栏渲染不阻塞原页面，翻译采用异步流式
- **兼容性**：支持 Chrome 114+（MV3），Edge 兼容
- **包大小**：目标 < 500KB（不含模型）

---

## 六、开发计划

| 阶段 | 内容 | 预计时间 |
|-----|------|---------|
| P0 | 插件骨架、设置页、API Key 配置 | 1h |
| P1 | 内容提取、分栏布局渲染 | 2h |
| P2 | Qwen3.5-Plus API 流式调用、逐段翻译 | 2h |
| P3 | 同步滚动、段落颜色映射高亮 | 1h |
| P4 | 右键菜单、快捷键、进度条 | 1h |
| P5 | 错误处理、UI 打磨、图标 | 1h |

---

## 七、确认问题

1. **分栏宽度**：默认 50:50 ？
2. **翻译粒度**：按段落翻译，整页显示时，多次调用
3. **选中翻译**：否需要支持选中部分文字单独翻译（气泡框）
4. **是否需要历史记录**：记录已翻译的页面
5. **API Key 来源**：用户自行在供应商控制台获取，插件不内置默认 Key；Token Plan 使用对应供应商的专用 Key / Base URL
