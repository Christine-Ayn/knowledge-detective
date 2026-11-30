# 发布为在线体验链接

## 推荐方式：GitHub + Render

这条路线保留当前完整网页和 DeepSeek 后端。

1. 注册 GitHub 和 Render 账号。
2. 在 GitHub 新建一个空仓库。
3. 将本项目上传到该仓库。不要上传 `.env.local`，它已经在 `.gitignore` 中。
4. 登录 Render，选择 New，然后选择 Blueprint。
5. 连接刚创建的 GitHub 仓库。Render 会读取 `render.yaml`。
6. 当 Render 要求填写 `OPENAI_API_KEY` 时，填入 DeepSeek 密钥。
7. 点击部署。完成后会得到一个 `https://知识侦探局....onrender.com` 形式的公开链接。
8. 用无痕窗口打开链接，不登录即可访问，并确认右上角显示“AI 在线”。

Render 免费服务长时间无人访问后会休眠，老师第一次打开可能需要等待约一分钟。

## 上传 GitHub 的简单方法

在项目目录初始化并推送：

```powershell
cd C:\Users\Christine\Documents\Codex\2026-11-29\wo\outputs\knowledge-detective
git init
git add .
git commit -m "feat: knowledge detective agent"
git branch -M main
git remote add origin 你的GitHub仓库地址
git push -u origin main
```

如果电脑没有 Git，可以直接在 GitHub 网页中上传整个文件夹。

## 平台型发布：扣子或千问

如果不希望部署网页，可以在扣子等平台重建一个智能体，上传知识资料并配置工作流。公开分享链接同样无需访问者登录，但不会保留当前自行设计的黑红界面。

关键配置：

- 人设与回复逻辑：使用设计说明文档中的系统提示词。
- 知识库：上传允许使用、无敏感信息的原始资料。
- 工作流：资料解析 -> 事实抽取 -> 三份证词 -> 错误校验 -> 用户指认 -> 原文举证 -> 复盘。
- 发布渠道：选择公开分享，并确认未开启登录或团队权限限制。

## Render 无法访问时的备用方案

可以使用 Zeabur 或 Railway 从同一个 GitHub 仓库部署。两者都支持 Node 常驻服务，不需要改代码。

通用配置：

- Build Command：`npm install`
- Start Command：`npm start`
- OpenAPI Key 变量：`OPENAI_API_KEY`
- `OPENAI_BASE_URL=https://api.deepseek.com`
- `OPENAI_MODEL=deepseek-chat`
- `HOST=0.0.0.0`

部署完成后，在平台中生成公开域名，并使用无痕窗口确认页面无需登录即可打开。
