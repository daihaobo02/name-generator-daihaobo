// 练习三：AI 起名平台 —— 流式生成接口（Vercel Serverless 函数）
// 一套共用调用代码，通过 modelConfigMap 适配豆包 / DeepSeek / 通义千问 / Kimi。

const { createClient } = require('@supabase/supabase-js');

// ===== 多模型配置表：各模型地址、密钥环境变量名、模型标识 =====
// 各家均提供 OpenAI 兼容网关，入参（messages、stream:true）、SSE 分片、delta.content、
// 鉴权头 Authorization: Bearer 完全对齐 OpenAI 标准，因此后端只需一段 fetch 循环适配。
const modelConfigMap = {
  doubao: {
    baseURL: 'https://ark.cn-beijing.volces.com/api/v1',
    apiKeyEnv: 'DOUBAO_API_KEY',
    model: 'doubao-pro-32k',
    label: '豆包（火山方舟）',
  },
  deepseek: {
    baseURL: 'https://api.deepseek.com/v1',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    model: 'deepseek-chat',
    label: 'DeepSeek',
  },
  qwen: {
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyEnv: 'QWEN_API_KEY',
    model: 'qwen-plus',
    label: '通义千问',
  },
  kimi: {
    baseURL: 'https://api.moonshot.cn/v1',
    apiKeyEnv: 'KIMI_API_KEY',
    model: 'moonshot-v1-8k',
    label: 'Kimi',
  },
};

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return createClient(url, key);
}

function json(res, status, payload) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return json(res, 405, { error: '仅支持 POST 请求' });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  } catch (e) {
    return json(res, 400, { error: '请求体不是合法 JSON' });
  }

  const requirement = String(body.requirement || '').trim();
  const modelKey = String(body.model || 'doubao').trim();
  const style = String(body.style || '').trim();

  if (!requirement) {
    return json(res, 400, { error: '请输入起名需求' });
  }
  const config = modelConfigMap[modelKey];
  if (!config) {
    return json(res, 400, { error: '不支持的模型：' + modelKey });
  }

  const apiKey = process.env[config.apiKeyEnv];
  if (!apiKey) {
    return json(res, 503, { error: `尚未配置 ${config.label} 的密钥（环境变量 ${config.apiKeyEnv}）` });
  }

  const styleHint = style ? `，起名风格要求：${style}` : '';
  const systemPrompt =
    '你是一个专业起名顾问。根据用户的需求，给出 3 组名字方案，每组包含：名字、读音（如有）、寓意解释。' +
    '文字条理清晰，用条目列出，不要输出多余的开场白。';
  const userPrompt = `用户需求：${requirement}${styleHint}`;

  const upstreamUrl = config.baseURL.replace(/\/$/, '') + '/chat/completions';

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        stream: true,
      }),
    });
  } catch (err) {
    return json(res, 502, { error: '调用大模型失败：' + err.message });
  }

  if (!upstream.ok || !upstream.body) {
    const errText = await upstream.text().catch(() => '');
    return json(res, upstream.status || 502, { error: '大模型返回错误：' + errText.slice(0, 300) });
  }

  // ===== 开启 SSE 流式响应 =====
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders && res.flushHeaders();

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let fullText = '';
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (data === '[DONE]') continue;

        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch (e) {
          continue;
        }
        const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
        const content = delta && delta.content;
        if (content) {
          fullText += content;
          res.write(`data: ${JSON.stringify({ content })}\n\n`);
        }
      }
    }
  } catch (err) {
    res.write(`data: ${JSON.stringify({ error: '流式读取中断：' + err.message })}\n\n`);
  }

  // ===== 落库：保存本次起名需求、方案、所用模型 =====
  if (fullText.trim()) {
    try {
      const sb = getSupabase();
      if (sb) {
        await sb.from('name_history').insert({
          user_requirement: requirement,
          name_result: fullText,
          model_name: config.label || modelKey,
        });
      }
    } catch (e) {
      // 历史记录写入失败不影响本次流式结果
      console.error('保存历史失败：', e.message);
    }
  }

  res.write('data: [DONE]\n\n');
  res.end();
};
