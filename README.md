# Vinyl Orbit · 声音唱片

Record a short sound and draw a label for a spinning record. The recording and pressing views can be explored on one machine. A two-iPad event also needs a shared storage service.

## Preview locally

Use Node.js 24. Start the Vite development server from the repository root.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Use `/recorder` for audio and artwork, then `/vinyl` for the pressing view. A browser requires a secure context for microphone access. Localhost works during development.

## 双设备活动

1. 先在本机用合成音频走通录音、绘制和导出。
2. 参考[部署说明](DEPLOY_ALIYUN.md)与[配置示例](.env.example)连接共享存储，再用两台设备分别打开录音端与制作端。两个独立浏览器的本地存储无法自动同步。
3. 使用 HTTPS，活动前验证录音、跨设备读取、下载和删除流程。采集或分享可识别的声音前先取得授权。

Variables prefixed with `VITE_` are included in the browser bundle. Keep privileged storage tokens in the backend environment.

Run `npm run deploy:check` for TypeScript and the production build. This check does not publish anything or test AirDrop.
