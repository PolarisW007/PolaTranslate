# PolaTranslate — AI 双栏对照翻译 Chrome 扩展

> 支持多家 OpenAI-compatible 模型供应商，右侧翻译面板与左侧原页面并排显示，点击导航自动同步刷新。

![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4?logo=googlechrome&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-green)
![OpenAI Compatible](https://img.shields.io/badge/API-OpenAI--Compatible-orange)

---

## ✨ 功能特性

| 功能 | 说明 |
|------|------|
| **双栏对照** | 原页面保持在左侧完整可交互，译文固定在右侧面板 |
| **SPA 导航同步** | 点击左侧链接，右侧自动检测 URL 变化并重新翻译 |
| **HTML 结构保留** | 克隆原页面 DOM，图片、代码块、标题层级完整还原 |
| **逐段 AI 翻译** | 每段独立调用当前配置的模型，实时显示翻译进度 |
| **多供应商配置** | 默认 MiniMax M3.1 Flash，可切换模型。支持阿里云、MiniMax、MiMo、GLM、Kimi、DeepSeek 和自定义 OpenAI-compatible 端点 |
| **Token Plan** | 支持按供应商配置标准 API 与 Token Plan 专用 Key / Base URL |
| **拖拽调宽** | 左右面板比例可拖拽调整 |
| **选中翻译** | 选中任意文字弹出翻译气泡 |
| **赛博朋克 UI** | 深色高对比设计，popup / options / 内容面板三套界面 |
| **隐私安全** | API Key 仅存储在本地 `chrome.storage.local`，不上传 |

---

## 🚀 安装方法

1. 从 [GitHub Releases](https://github.com/PolarisW007/PolaTranslate/releases) 下载并解压 ZIP，也可克隆本仓库
   ```bash
   git clone https://github.com/PolarisW007/PolaTranslate.git
   ```

2. 打开 Chrome，进入 `chrome://extensions/`

3. 开启右上角 **开发者模式**

4. 点击 **加载已解压的扩展程序**，选择包含 `manifest.json` 的解压目录或项目根目录。

5. 点击扩展图标进入设置。MiniMax 默认为 Token Plan，填入自己的订阅 SK，保存后点击「测试连接」。

---

## 🔄 更新插件

### 本地开发版

1. 打开 Chrome，进入 `chrome://extensions/`
2. 开启右上角 **开发者模式**
3. 找到 PolaTranslate
4. 点击扩展卡片上的 **重新加载** 按钮
5. 打开扩展设置页，确认版本已加载到当前本地代码

### 打包发布

```bash
bash scripts/pack-extension.sh
```

产物会生成在：

```text
release/artifacts/PolaTranslate-<version>.zip
```

如果要走私有 CRX 自动更新，需要准备固定 `.pem` 私钥、HTTPS 托管地址和 `update_url`。详细步骤见：

```text
docs/pola/project-knowledge/release/2026-06-20-chrome-extension-update-runbook.md
```

---

## 🔧 配置说明

点击扩展图标旁的 ⚙️ 设置按钮，可配置：

- **供应商**：阿里云、MiniMax、MiMo、GLM、Kimi、DeepSeek、自定义 OpenAI-compatible
- **调用计划**：标准 API 或 Token Plan
- **API Key / Token Plan Key**：由用户自行在供应商控制台获取，仅保存在本地
- **API 端点**：供应商默认端点，可按 Token Plan 或区域要求修改
- **模型**：默认随供应商带出，也可改为其他兼容模型
- **目标语言**：中文、英文、日语等 10 种语言
- **翻译风格**：正式 / 口语化 / 学术严谨
- **面板宽度**：右侧翻译面板占屏幕宽度比例（25%~75%）
- **自定义 Prompt**：覆盖默认 System Prompt

---

## 📖 使用说明

### 1. 首次配置

1. 打开 `chrome://extensions/`，确认 PolaTranslate 已加载。
2. 点击扩展图标，进入 **设置**。
3. 新安装默认选中 MiniMax M3.1 Flash。可以切换供应商，或在模型下拉框选择预设和自定义模型 ID。
4. 选择调用计划：
   - 普通平台 Key：选择 **标准 API**
   - `sk-cp` / Coding / Token Plan Key：选择 **Token Plan**
5. 填写 Key、端点和模型后点击 **保存配置**。
6. 点击 **测试连接**，看到连接成功后再使用页面翻译。

### 2. MiniMax 推荐配置

| 项 | 推荐值 |
| --- | --- |
| 供应商 | `MiniMax` |
| 调用计划 | `Token Plan` |
| Token Plan 端点 | `https://api.minimaxi.com/v1` |
| 模型 | `MiniMax-M3.1-Flash` |
| 目标语言 | `中文` |
| 自定义 Prompt | 先留空 |

旧版 MiniMax 预设在首次升级时迁移到 `MiniMax-M3.1-Flash`。可随时切换到 `MiniMax-M4`、`MiniMax-M3` 或填写自定义模型 ID。已有供应商、端点及各自的 Key 会保留。短句翻译和连接测试为 Flash 和 M4 预留思考与译文预算。

### 3. 页面翻译

1. 打开要翻译的网页。
2. 点击扩展弹窗里的 **翻译当前页面**，或使用快捷键 `Alt + T`。
3. 左侧保留原网页，右侧显示译文面板。
4. 右侧顶部会显示当前插件版本，例如 `v1.2.0`。
5. 翻译状态说明：
   - `DONE 中文 ✓`：翻译完成。
   - `PARTIAL x/y`：部分文本失败，鼠标悬停失败段落可看错误。
   - `RESIDUE x/y`：仍检测到普通英文残留，通常是模型返回不完整或页面结构异常。
   - `NO CHANGE`：模型返回内容与原文基本一致，建议检查目标语言或 Prompt。

### 4. 更新本地版本

1. 拉取或替换本地代码。
2. 打开 `chrome://extensions/`。
3. 找到 PolaTranslate，点击 **重新加载**。
4. 打开任意页面触发翻译，确认右侧顶部版本号是最新版本。

如果版本号没变，说明 Chrome 加载的不是当前项目目录；删除旧扩展后重新选择项目根目录加载。

### 5. 打包给他人安装

```bash
bash scripts/pack-extension.sh
```

打包产物在：

```text
release/artifacts/PolaTranslate-<version>.zip
```

Chrome 开发者模式下可以解压该 zip 后选择解压目录加载。

### 6. 常见问题

| 问题 | 处理方式 |
| --- | --- |
| 测试连接返回 `invalid api key (2049)` | 检查 Key 是否属于当前 MiniMax 控制台、是否开通 OpenAI-compatible Chat Completions 权限、是否选对标准 API / Token Plan |
| 页面仍有少量英文 | 确认版本至少为 `v1.1.6`，清空自定义 Prompt 后重试 |
| 翻译很慢 | `v1.1.6` 已启用批量段落翻译；如果页面很长，等待顶部进度完成即可 |
| 右侧显示旧版本 | 到 `chrome://extensions/` 点重新加载，或删除旧扩展后重新加载当前项目目录 |
| Key 不想提交到代码 | Key 只存在 `chrome.storage.local`，不要写入源码、README、截图或 issue |

---

## ⌨️ 快捷键

| 快捷键 | 功能 |
|--------|------|
| `Alt + T` | 切换翻译开/关 |

---

## 📁 项目结构

```
PolaTranslatePlugin/
├── manifest.json          # Chrome 扩展配置（MV3）
├── background/
│   └── service_worker.js  # 后台服务：上下文菜单、API 测试
├── content/
│   ├── content.js         # 核心：面板构建、翻译、SPA 导航监听
│   ├── content.css        # 面板样式（赛博朋克风）
│   └── extractor.js       # 基于 Readability 的内容提取
├── popup/
│   ├── popup.html/js/css  # 工具栏弹窗 UI
├── options/
│   ├── options.html/js/css # 设置页 UI
├── lib/
│   └── Readability.js     # Mozilla Readability（内容提取）
└── icons/                 # 扩展图标
```

---

## 🛠 技术栈

- **Chrome Extension Manifest V3**
- **OpenAI-compatible Chat Completions API**
- 内置供应商预设：DashScope、MiniMax、MiMo、GLM / Z.AI、Kimi / Moonshot、DeepSeek
- **Mozilla Readability**（智能正文提取）
- 原生 JS + CSS（无框架依赖）

---

## 📄 License

MIT
