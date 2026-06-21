# SDD：多供应商 API Config 与 Token Plan

## 项目 Arch Reference 摘要

- arch-reference：`docs/pola/arch-reference.md`
- 项目为无构建步骤 Chrome MV3 扩展，options/popup/content/background 均为原生 JS。
- 供应商配置必须以普通脚本复用，不能依赖模块打包。
- API Key 存在 `chrome.storage.local`，源码和文档不得包含真实 Key。

## 架构选型

| 候选方案 | 一致性 | 复用 | 风险 | 结论 |
| --- | --- | --- | --- | --- |
| A 继续在每个文件复制默认配置 | 低 | 低 | 容易配置漂移和继续泄漏 Key | 拒绝 |
| B 新增共享 provider presets 脚本 | 高 | 高 | 需更新 manifest/options 脚本加载顺序 | 采用 |
| C 引入构建工具和模块系统 | 中 | 中 | 改动范围过大 | 拒绝 |

推荐方案：新增 `lib/provider-presets.js`，提供 provider 预设、配置迁移、有效配置解析、URL/header/body 构建函数。所有入口复用它。

## 数据结构

```js
{
  provider: "aliyun",
  providerConfigs: {
    aliyun: {
      apiKey: "",
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      model: "qwen-plus",
      planMode: "standard",
      tokenPlanApiKey: "",
      tokenPlanBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1"
    }
  }
}
```

兼容 top-level 字段：`apiKey/baseUrl/model` 继续写入当前 active provider 对应值。

## 数据流

```mermaid
flowchart TD
  A["options 保存 providerConfigs"] --> B["chrome.storage.local"]
  B --> C["popup 展示当前供应商和 Key 状态"]
  B --> D["content 获取有效 provider config"]
  B --> E["background 获取有效 provider config"]
  D --> F["页面/选中翻译 Chat Completions"]
  E --> G["API 测试和后台翻译消息"]
```

## 文件改动计划

| 文件 | 操作 | 内容 |
| --- | --- | --- |
| `lib/provider-presets.js` | 新增 | provider 预设、迁移、请求构建 |
| `manifest.json` | 修改 | content script 提前加载 provider presets |
| `background/service_worker.js` | 修改 | 移除硬编码 Key，复用请求构建 |
| `content/content.js` | 修改 | 移除硬编码 Key，复用有效配置 |
| `options/options.html/js/css` | 修改 | 新增供应商和 Token Plan 配置 UI |
| `popup/popup.html/js` | 修改 | 展示当前供应商 |
| `README.md`、`PRD.md` | 修改 | 更新多供应商和安全说明 |

## 测试策略

- `node --check` 检查新增/修改 JS 语法。
- `git diff --check` 检查空白和 diff 卫生。
- 人工检查静态 HTML/JS 字段 ID 是否匹配。
- 外部 API 真实调用需要用户自己的 Key，本次不使用真实 Key。

## 部署与回滚

- 不涉及生产部署、数据库、服务重启。
- 回滚方式：撤回本次文件改动，用户本地 `chrome.storage.local` 中旧 top-level 配置仍保留。
