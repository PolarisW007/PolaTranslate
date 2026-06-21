# PRD：多供应商 API Config 与 Token Plan

## 用户流程

```mermaid
flowchart TD
  A["用户打开设置页"] --> B["选择模型供应商"]
  B --> C["选择标准模式或 Token Plan"]
  C --> D["填写对应 API Key、Base URL、模型"]
  D --> E["点击测试连接"]
  E --> F{"连接结果"}
  F -->|成功| G["保存设置并用于翻译"]
  F -->|失败| H["显示错误并允许修改配置"]
  G --> I["用户在 popup 或右键菜单触发翻译"]
  I --> J["系统按当前供应商配置调用 Chat Completions"]
```

## 页面行为

- API Config 区域新增供应商下拉框。
- 供应商切换时自动带出官方默认 Base URL、Token Plan Base URL 和推荐模型，但保留用户已保存的该供应商配置。
- 调用计划提供：
  - 标准模式：使用标准 API Key 和标准 Base URL。
  - Token Plan：使用 Token Plan API Key 和 Token Plan Base URL；如果未单独填写 Token Plan Key，则不静默复用标准 Key，避免误扣费或调用错误。
- Base URL、Token Plan Base URL、模型名均可编辑。
- popup 展示当前供应商和当前 Key 配置状态。

## 异常态

- 未配置当前计划需要的 Key：提示用户先配置 API Key。
- 供应商返回非 2xx：展示供应商返回的 error message 或 HTTP 状态。
- 流式响应缺少 `data:` 行或解析失败：跳过异常片段，不中断已完成文本；最终错误仍按现有机制提示。

## 兼容要求

- 旧用户已有 `apiKey/baseUrl/model` 时，迁移为阿里云供应商的标准模式配置。
- 仍保留 top-level 字段，降低 popup/content/background 读取风险。
- 不改变目标语言、翻译风格、自定义 prompt、分栏比例、高亮等现有功能。
