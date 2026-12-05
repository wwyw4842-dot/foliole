# Foliole 词汇分生叶

Foliole 是一款 Chrome / Edge 阅读扩展。在网页上选中词句即可翻译，收藏单词时会一起保存原句；阅读长文时，可以切换整页双语。

[官网](https://foliole.suoniu-tech.cn/) · [国内直接下载](https://foliole.suoniu-tech.cn/download) · [备用官网](https://folio.suoniu-tech.cn/foliole/) · [GitHub Releases](https://github.com/wwyw4842-dot/foliole/releases/latest)

## 安装

1. 从[国内下载地址](https://foliole.suoniu-tech.cn/download)或 [GitHub Releases](https://github.com/wwyw4842-dot/foliole/releases/latest) 的 **Assets** 中下载 `foliole-2.0.0.zip`，解压到准备长期保存的目录。
2. 在 Chrome 打开 `chrome://extensions/`，或在 Edge 打开 `edge://extensions/`，开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择含有 `manifest.json` 的文件夹。
4. 打开普通网页，选中一个词，再点击「译」。用 `Alt+Shift+T` 切换整页双语。

## 翻译与复习

Google、Bing、火山翻译和 MyMemory 支持免密翻译。使用自己的云端模型时，打开「设置 → 翻译服务」，选择供应商，填写 API Key，点击「保存并测试」。测试成功后可点击「用于快速翻译」，也可以为深度解读、学习与写作、例句生成分别选择模型。

翻译请求由扩展后台直接发给所选服务。服务会收到待翻译的文字和相应请求所需的上下文。备用服务按设置的顺序尝试；也可以配置本机 Ollama。服务密钥加密保存在当前浏览器的本地存储。图片文字识别使用随扩展打包的中英文模型。

生词本可以独立使用。已有 Folio 桌面端的用户可以在扩展设置中复制扩展 ID，到桌面端「扉页 → 数据」生成配对码，再回到扩展连接并同步。

## 从源码构建

使用 Node.js 24。

```sh
npm ci
npm run build
```

加载生成的 `dist/` 目录即可使用。在仓库根目录运行以下命令可验证代码和浏览器流程。

```sh
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
```

## 许可

Foliole 自有代码按 [MIT 许可证](LICENSE) 发布。[第三方许可声明](THIRD_PARTY_NOTICES.txt)列出了随安装包分发的软件和 OCR 模型。

[版本记录](CHANGELOG.md)
