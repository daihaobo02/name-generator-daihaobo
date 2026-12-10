# 练习三：AI 起名平台

低代码开发实践课堂项目。Vercel Serverless 函数 + Supabase，支持豆包 / DeepSeek / 通义千问 / Kimi 多模型切换，SSE 流式输出名字方案，并把需求、方案、所用模型存入历史表。

## 目录结构

```
name-generator/
├── index.html          # 前端页面（需求输入、模型/风格选择、流式展示、历史列表）
├── api/
│   ├── name.js         # POST 流式生成名字方案（OpenAI 兼容网关，modelConfigMap 适配多模型）
│   └── history.js      # GET 起名历史记录
├── sql/
│   └── init.sql        # name_history 建表 SQL + 匿名读写 RLS 策略
├── .env.example        # 环境变量样例（密钥不入库）
├── package.json
└── README.md
```

## 环境变量

在 Vercel 项目 Settings → Environment Variables 中配置，密钥一律走环境变量，不写进代码、不上传 GitHub。

| 变量 | 说明 |
| --- | --- |
| `SUPABASE_URL` | Supabase 项目地址 |
| `SUPABASE_ANON_KEY` | Supabase anon public key（公开客户端密钥） |
| `DOUBAO_API_KEY` | 豆包 / 火山方舟密钥 |
| `DEEPSEEK_API_KEY` | DeepSeek 密钥 |
| `QWEN_API_KEY` | 通义千问密钥（compatible-mode 地址） |
| `KIMI_API_KEY` | Kimi 密钥 |

## 模型配置（OpenAI 兼容网关）

| 模型 | 接口地址 | 环境变量 |
| --- | --- | --- |
| 豆包（火山方舟） | https://ark.cn-beijing.volces.com/api/v1 | `DOUBAO_API_KEY` |
| DeepSeek | https://api.deepseek.com/v1 | `DEEPSEEK_API_KEY` |
| 通义千问 DashScope | https://dashscope.aliyuncs.com/compatible-mode/v1 | `QWEN_API_KEY` |
| Kimi（月之暗面） | https://api.moonshot.cn/v1 | `KIMI_API_KEY` |

## 部署步骤

1. 先在 Supabase SQL Editor 执行 `sql/init.sql`，创建 `name_history` 表。
2. 代码推送到 GitHub main 分支。
3. Vercel 导入该仓库，在环境变量中填入上述配置（与本地 `.env` 一致）。
4. 等待部署完成，访问 Vercel 分配的公网网址即可使用。

## 安全说明

- 大模型密钥只存环境变量，不提交 `.env`（已在 `.gitignore` 排除）。
- 通义千问必须使用 `compatible-mode` 兼容地址。
- 切换模型报错时，对照官方 curl 文档核对接口地址与鉴权头（`Authorization: Bearer xxx`）。
