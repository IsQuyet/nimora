---
id: 9a4f6cd8-744f-4c2b-b45c-b9594b2be761
title: Nimora 部署教程
description: 从零把 Nimora 部署上线：Vercel + Neon 一键部署、开启 GitHub 登录的管理后台、配置图片存储与 AI 供应商，以及本地与 Docker 自托管的最短路径。
format: nimora-post/v1
---

这篇教程只讲最短路径。完整的环境变量表、数据脚本和更多部署方式见仓库里的 [INSTALLATION.md](https://github.com/IsQuyet/nimora/blob/main/INSTALLATION.md)。部署完成后，你可以在 `/admin/posts` 删除本文。

## 准备工作

- 一个 GitHub 账号：既用于部署，也用于登录管理后台。
- 一个 Vercel 账号（部署到 Vercel 时需要）。
- 本地开发需要 Node.js 24 或更高版本和 Git。

## 方案一：Vercel + Neon 一键部署

### 1. 部署站点

点击仓库 README 里的 **Deploy with Vercel** 按钮，按引导完成两件事：

1. 把仓库克隆到你自己的 GitHub 账号下。
2. 挂载 **Neon PostgreSQL**。Vercel 会自动写入 `DATABASE_URL`。

首次构建时会自动执行建表迁移和初始化，并在空库里导入 `content/` 下的示例站点资料、示例文章与示例画廊。示例数据只在全新空库里导入一次，你删除之后不会再恢复。构建完成后，公开站点就可以访问了。

### 2. 开启管理后台

后台默认是关闭的，需要补上 4 个环境变量。打开 `https://<你的域名>/login`，页面里有 4 步向导，按它操作即可：

1. 在 GitHub 创建一个 OAuth App。页面会给出可直接复制的 Homepage URL 和回调地址（Authorization callback URL，形如 `https://<你的域名>/api/auth/callback/github`）。创建后得到 `GITHUB_CLIENT_ID`，并生成 `GITHUB_CLIENT_SECRET`。
2. 输入你的 GitHub 用户名，查出对应的数字账号 ID，作为 `ADMIN_GITHUB_ID`。只有这个账号可以登录后台。
3. 生成 `AUTH_SECRET`，它是 32 字节的随机密钥。
4. 把这 4 个变量填入配置。

在 Vercel 项目的 **Settings → Environment Variables** 里添加这 4 个变量，然后到 **Deployments** 触发一次 **Redeploy**。

> 如需轮换 `AUTH_SECRET`，请将旧密钥暂存到环境变量 `AUTH_SECRET_PREVIOUS`、新密钥写入 `AUTH_SECRET` 并重新部署或重启，`setup.ts` 会在构建/启动阶段自动把全库加密凭据升级到新密钥，随后即可移除 `AUTH_SECRET_PREVIOUS`；自托管未填 `AUTH_SECRET` 时则可直接在 `/admin/settings/system` 一键原地轮换。

### 3. 在后台完成设置

登录 `/admin` 后进入 `/admin/settings`，按需配置：

| 页面 | 作用 |
| --- | --- |
| `/admin/settings/site` | 站点名称、作者简介、社交链接、项目与经历、首页板块编排（含 JSON 导入导出） |
| `/admin/settings/preferences` | 站点默认语言、默认 OKLCH 强调色与编辑器默认行为等全站非涉密偏好 |
| `/admin/settings/agent` | 已注册模型的启用/默认/公开范围、作者写作规范与公开 AI 断路器策略 |
| `/admin/settings/access` | 已登录 GitHub 账号的评论与公开 AI 访问权限限制 |
| `/admin/settings/system` | 运行环境与主密钥热轮换、S3 / R2 媒体存储、AI 供应商接入与单模型探活以及加密评论 Webhook |
| `/admin/guide` | 站内配置检查清单与 GitHub ID / `AUTH_SECRET` 查询生成辅助工具 |

使用 Cloudflare R2 时，Region 填 `auto`，Endpoint 填 `https://<Account_ID>.r2.cloudflarestorage.com`。启用 R2 并配置好桶 CORS 后，浏览器会在本地剥离 EXIF 并转为 WebP 后通过 SigV4 预签名 URL 直传对象存储（单图最高 10 MB，绕开 Serverless 请求体限制）；未配置 CORS 时自动平滑回退到服务端上传通道。

存储和 AI 的密钥只进不出：保存后后台只显示是否已配置，不会回显明文。

## 方案二：本地运行

```bash
git clone https://github.com/IsQuyet/nimora.git
cd nimora
npm ci
cp .env.example .env.local
npm run dev
```

`DATABASE_URL` 留空时，本地会使用内置的 PGlite 数据库，数据保存在 `.data/` 目录，不需要安装 PostgreSQL。启动前会自动建表并导入示例数据，访问 `http://localhost:3000` 即可预览。要使用后台，同样需要按上文第 2 步配置 GitHub 登录的 4 个变量，回调地址改成 `http://localhost:3000/api/auth/callback/github`。

## 方案三：Docker Compose 自托管

仓库自带 `Dockerfile` 和 `compose.yaml`（PostgreSQL 17 加 Nimora）：

```bash
cp .env.example .env
# 编辑 .env，填写 SITE_URL 与后台登录相关变量
docker compose up -d --build
```

在公网使用时，建议用 Nginx 或 Caddy 终止 HTTPS 再反向代理到 Nimora，并透传 `Host`、`X-Forwarded-Proto` 和 `X-Forwarded-Host`。

## 写下第一篇文章

- 在 `/admin/posts/new` 直接写作，也可以在 `/admin/import` 上传 `.md` 或 `.markdown` 文件，导入后是草稿，确认后再发布。
- 命令行批量导入：`npm run db:import`，会把 `content/blog/` 下的文章导入为已发布。
- 文章的 front matter 需要 `id`（UUID）、`title`、`description` 和 `format: nimora-post/v1`。支持的正文语法见 [Markdown 语法示范](/blog/8b9e6c1a-4c3b-4e92-9f41-2d8a7f5e3c10)。

## 常见问题

**打开站点提示数据库未配置。** 部署到 Serverless 平台时必须提供 `DATABASE_URL`。在 Vercel 上请确认 Neon 已挂载到当前项目。

**GitHub 登录后回到登录页或报错。** 先检查 OAuth App 的回调地址是否和站点域名完全一致，再确认 `ADMIN_GITHUB_ID` 填的是数字 ID，而不是用户名。

**需要安全轮换 `AUTH_SECRET` 时如何避免配置失效？** 环境变量模式只需将旧密钥写入 `AUTH_SECRET_PREVIOUS`、新密钥写入 `AUTH_SECRET` 并重启/重新部署，初始化脚本会自动完成全库密文重加密，随后删除 `AUTH_SECRET_PREVIOUS` 即可；自托管留空 `.data/auth-secret` 模式则直接在 `/admin/settings/system` 点击原地轮换。
