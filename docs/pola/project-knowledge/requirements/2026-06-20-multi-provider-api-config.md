# 需求记录：多供应商 API Config 与 Token Plan 支持

## 原始需求

用户要求读取项目代码并优化升级：可用的 API Config 除了阿里云外，增加支持 MiniMax、MiMo、GLM、Kimi、DeepSeek 的 API，以及各家的 Token Plan 配置和调用。

## 目标

- 在现有设置页中增加模型供应商选择。
- 支持阿里云、MiniMax、MiMo、GLM、Kimi、DeepSeek 的 OpenAI-compatible Chat Completions 调用。
- 支持按供应商保存 API Key、Base URL、模型、调用计划。
- 支持 Token Plan 模式：可配置专用 Token Plan Base URL 和 Token Plan Key，并在调用时使用。
- 移除源码中的默认 API Key，避免提交密钥。

## 非目标

- 不接入非 Chat Completions 协议。
- 不实现云端密钥同步、账号系统、计费查询或用量统计。
- 不承诺所有供应商的所有模型都支持流式输出；保留可编辑模型名和端点以适配官方变更。

## 验收标准

- A1 文档：需求、架构/SDD、开发日志记录本次变更范围、风险和验证。
- A2 配置：设置页可选择阿里云、MiniMax、MiMo、GLM、Kimi、DeepSeek，并能按供应商保存独立配置。
- A3 Token Plan：设置页可切换标准模式/Token Plan 模式；Token Plan 模式优先使用专用 Base URL 和 Key。
- A4 调用：翻译、选中翻译、API 测试都通过统一 provider 配置生成 URL、headers 和 body。
- A5 安全：源码不再包含默认真实形态 API Key；未配置 Key 时提示用户配置。
- A6 兼容：旧的 top-level 配置字段仍可被读取，旧入口、popup、options、内容页翻译流程保持可用。
- A7 验证：运行语法检查或可用的静态检查，记录无法真实调用外部 API 的原因。

## 风险等级

P2。该需求涉及外部 AI API、用户密钥、Token Plan 专用端点和翻译主流程。需要保留旧配置兼容、避免泄漏密钥，并允许供应商端点变化时用户手动修正。
