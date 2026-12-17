# 阿里云 ECS 部署

这个部署方式不依赖 Vercel。Node 服务会同时提供网页和 `/api`，录音队列与唱片原图会写入服务器磁盘。

## 服务器目录

```bash
/opt/vinyl-orbit
```

## 环境变量

```bash
PORT=80
VINYL_STORAGE_DRIVER=fs
VINYL_DATA_DIR=/opt/vinyl-orbit/data
```

## 首次部署

在服务器上安装 Node.js 20、PM2 后，把项目上传到 `/opt/vinyl-orbit`，然后运行：

```bash
cd /opt/vinyl-orbit
npm install
VITE_VINYL_API_BASE=/api npm run build
mkdir -p /opt/vinyl-orbit/data
PORT=80 VINYL_STORAGE_DRIVER=fs VINYL_DATA_DIR=/opt/vinyl-orbit/data pm2 start server/aliyun-server.mjs --name vinyl-orbit
pm2 save
```

## 更新部署

```bash
cd /opt/vinyl-orbit
npm install
VITE_VINYL_API_BASE=/api npm run build
pm2 restart vinyl-orbit --update-env
```
