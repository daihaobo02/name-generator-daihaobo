// 练习三：获取起名历史记录（Vercel Serverless 函数）
const { createClient } = require('@supabase/supabase-js');

function json(res, status, payload) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return json(res, 405, { error: '仅支持 GET 请求' });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !/^https?:\/\//i.test(url)) {
    return json(res, 503, { error: '尚未配置 Supabase 环境变量' });
  }

  try {
    const sb = createClient(url, key);
    const { data, error } = await sb
      .from('name_history')
      .select('id, user_requirement, name_result, model_name, created_at')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return json(res, 500, { error: error.message });
    res.status(200).setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data || []));
  } catch (err) {
    json(res, 503, { error: err.message });
  }
};
