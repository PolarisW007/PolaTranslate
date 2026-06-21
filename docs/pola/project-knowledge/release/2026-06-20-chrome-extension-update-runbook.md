# Release Runbook：Chrome 插件更新

## 发布结论

Not ready for private auto-update until a stable CRX hosting URL, extension ID, and signing key are confirmed. Ready for local unpacked extension reload.

## 发布面

- Chrome MV3 extension local files.
- Optional private CRX hosting for future automatic updates.
- No backend service, database migration, server restart, or cloud resource change.

## 本地开发版更新步骤

1. 在本仓库运行质量检查：
   ```bash
   node --check lib/provider-presets.js && \
   node --check background/service_worker.js && \
   node --check content/content.js && \
   node --check options/options.js && \
   node --check popup/popup.js
   ```
2. 打开 Chrome：`chrome://extensions/`
3. 开启「开发者模式」。
4. 找到 PolaTranslate。
5. 如果已经是「加载已解压」安装，点击该扩展卡片上的「重新加载」按钮即可更新到当前本地代码。
6. 如果尚未安装，点击「加载已解压的扩展程序」，选择项目根目录。
7. 打开扩展设置页，确认供应商下拉框、Token Plan、测试连接按钮可见。

## 打包 ZIP

运行：

```bash
bash scripts/pack-extension.sh
```

产物：

```text
release/artifacts/PolaTranslate-<version>.zip
```

该 ZIP 可用于 Chrome Web Store 上传，也可作为人工分发包。

## 私有自动更新准备

Chrome 私有自动更新需要：

- 固定签名私钥 `.pem`。
- 固定扩展 ID。
- 一个 HTTPS 可访问的 `.crx` 下载地址。
- 一个 HTTPS 可访问的 update manifest XML 地址。
- `manifest.json` 中配置 `update_url` 指向 XML 地址。

生成签名 CRX 示例：

```bash
CHROME_EXTENSION_KEY=/secure/path/pola-translate.pem bash scripts/pack-extension.sh
```

使用 `release/update-manifest.xml.template` 生成线上 XML：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">
  <app appid="你的扩展ID">
    <updatecheck codebase="https://example.com/PolaTranslate-1.1.0.crx" version="1.1.0" />
  </app>
</gupdate>
```

## 自动更新上线步骤

1. 确认 `.pem` 私钥已备份，且不会提交到 Git。
2. 使用固定 `.pem` 打包 `.crx`。
3. 上传 `.crx` 到 HTTPS 静态文件服务。
4. 上传更新 XML。
5. 在 `manifest.json` 增加：
   ```json
   "update_url": "https://example.com/updates.xml"
   ```
6. 将该版本安装到 Chrome。
7. 后续发版只需要递增 `manifest.json.version`、重新打包 CRX、更新 XML 中的 `version` 和 `codebase`。

## 回滚方案

- 本地开发版：回到上一版代码后，在 `chrome://extensions/` 点击「重新加载」。
- 私有 CRX：将 XML 中 `version` 和 `codebase` 指向已验证的旧版本 CRX；若 Chrome 已安装更高版本，通常不能自动降级，需要手动移除后安装旧版本。
- Chrome Web Store：上传回滚版本并等待商店审核。

## 发布后验证

- 打开 popup，确认 PROVIDER 和 API_KEY 状态显示正常。
- 打开 options，切换供应商和 Token Plan，确认配置不丢失。
- 使用自己的供应商 Key 点击「测试连接」。
- 在普通网页触发翻译，确认右侧面板出现译文。
