const ALLOWED_PREFIXES = ['/v8/finance/chart/', '/v1/finance/search'];
const YAHOO_HOSTS = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com',
];

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function extractYahooPath(rawUrl) {
  const url = new URL(rawUrl);
  let path = url.pathname;
  if (path.startsWith('/.netlify/functions/yahoo')) {
    path = path.slice('/.netlify/functions/yahoo'.length);
  } else if (path.startsWith('/api/yahoo')) {
    path = path.slice('/api/yahoo'.length);
  }
  return { path, search: url.search };
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { path, search } = extractYahooPath(req.url);
  const isAllowed = ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix));
  if (!isAllowed) {
    return new Response(JSON.stringify({ error: 'Endpoint not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let lastError = null;
  for (const host of YAHOO_HOSTS) {
    try {
      const upstream = await fetch(`${host}${path}${search}`, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
      });

      const body = await upstream.text();
      if (upstream.ok || upstream.status === 404 || upstream.status === 400) {
        const cacheSeconds = path.startsWith('/v1/finance/search') ? 300 : 30;
        return new Response(body, {
          status: upstream.status,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`,
            'Access-Control-Allow-Origin': '*',
          },
        });
      }
      lastError = `Upstream ${host} responded with ${upstream.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return new Response(
    JSON.stringify({ error: 'Yahoo Finance upstream unavailable', detail: lastError }),
    {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}
