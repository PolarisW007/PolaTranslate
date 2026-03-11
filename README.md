# PolaTranslate — AI 双栏对照翻译 Chrome 扩展

> 基于阿里云 Qwen-Plus 模型，右侧翻译面板与左侧原页面并排显示，点击导航自动同步刷新。

![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4?logo=googlechrome&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-green)
![Qwen Plus](https://img.shields.io/badge/Model-Qwen--Plus-orange)

---

## ✨ 功能特性

| 功能 | 说明 |
|------|------|
| **双栏对照** | 原页面保持在左侧完整可交互，译文固定在右侧面板 |
| **SPA 导航同步** | 点击左侧链接，右侧自动检测 URL 变化并重新翻译 |
| **HTML 结构保留** | 克隆原页面 DOM，图片、代码块、标题层级完整还原 |
| **逐段 AI 翻译** | 每段独立调用 Qwen-Plus，实时显示翻译进度 |
| **拖拽调宽** | 左右面板比例可拖拽调整 |
| **选中翻译** | 选中任意文字弹出翻译气泡 |
| **赛博朋克 UI** | 深色高对比设计，popup / options / 内容面板三套界面 |
| **隐私安全** | API Key 仅存储在本地 `chrome.storage.local`，不上传 |

---

## 🚀 安装方法

1. 克隆或下载本仓库
   ```bash
   git clone https://github.com/PolarisW007/PolaTranslate.git
   ```

2. 打开 Chrome，进入 `chrome://extensions/`

3. 开启右上角 **开发者模式**

4. 点击 **加载已解压的扩展程序**，选择项目根目录

5. 点击扩展图标 → 配置 **DashScope API Key**（在 [阿里云百炼控制台](https://dashscope.aliyun.com) 获取）

---

## 🔧 配置说明

点击扩展图标旁的 ⚙️ 设置按钮，可配置：

- **API Key**：阿里云 DashScope API Key（`sk-xxx`）
- **模型**：默认 `qwen-plus`，也可改为其他兼容模型
- **目标语言**：中文、英文、日语等 10 种语言
- **翻译风格**：正式 / 口语化 / 学术严谨
- **面板宽度**：右侧翻译面板占屏幕宽度比例（25%~75%）
- **自定义 Prompt**：覆盖默认 System Prompt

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
- **Qwen-Plus**（阿里云百炼 DashScope API）
- **Mozilla Readability**（智能正文提取）
- 原生 JS + CSS（无框架依赖）

---

## 📄 License

MIT
