const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_SYMBOL_RE = /^[A-Z0-9.-]{1,10}$/;

function downsample(values, maxPoints = 24) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length <= maxPoints) return clean;
  const out = [];
  const step = (clean.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(Number(clean[Math.round(i * step)].toFixed(2)));
  }
  return out;
}

async function fetchFromYahoo(symbol) {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=5m&range=1d&includePrePost=true`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json'
        },
        cf: {
          cacheTtl: 15,
          cacheEverything: true
        }
      });

      if (!res.ok) continue;
      const data = await res.json();
      const result = data?.chart?.result?.[0];
      const meta = result?.meta;
      if (!meta) continue;

      const timestamps = result?.timestamp || [];
      const closes = result?.indicators?.quote?.[0]?.close || [];
      const validCloses = [];
      let lastBarPrice = null;
      let lastBarTime = 0;

      for (let i = 0; i < closes.length; i++) {
        const val = closes[i];
        if (typeof val === 'number' && Number.isFinite(val)) {
          validCloses.push(val);
          lastBarPrice = val;
          if (typeof timestamps[i] === 'number') {
            lastBarTime = timestamps[i];
          }
        }
      }

      const regularPrice =
        typeof meta.regularMarketPrice === 'number' && Number.isFinite(meta.regularMarketPrice)
          ? meta.regularMarketPrice
          : null;
      const regularTime = typeof meta.regularMarketTime === 'number' ? meta.regularMarketTime : 0;

      const price =
        lastBarPrice !== null && lastBarTime > regularTime
          ? lastBarPrice
          : regularPrice ?? lastBarPrice;

      if (typeof price !== 'number' || !Number.isFinite(price)) continue;

      const prevClose =
        typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)
          ? meta.chartPreviousClose
          : typeof meta.previousClose === 'number' && Number.isFinite(meta.previousClose)
            ? meta.previousClose
            : price;

      const change = price - prevClose;
      const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;

      return {
        symbol,
        price: Number(price.toFixed(2)),
        previousClose: Number(prevClose.toFixed(2)),
        change: Number(change.toFixed(2)),
        changePercent: Number(changePercent.toFixed(2)),
        dayHigh:
          typeof meta.regularMarketDayHigh === 'number' ? Number(meta.regularMarketDayHigh.toFixed(2)) : null,
        dayLow:
          typeof meta.regularMarketDayLow === 'number' ? Number(meta.regularMarketDayLow.toFixed(2)) : null,
        currency: meta.currency || 'USD',
        marketTime: typeof meta.regularMarketTime === 'number' ? meta.regularMarketTime * 1000 : Date.now(),
        sparkline: downsample(validCloses, 24),
        source: 'yahoo'
      };
    } catch {
      // Try next host
    }
  }
  return null;
}

function parseNumeric(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[$,%\s,+]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

async function fetchFromNasdaq(symbol) {
  try {
    const url = `https://api.nasdaq.com/api/quote/${encodeURIComponent(symbol)}/info?assetclass=stocks`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json, text/plain, */*',
        Origin: 'https://www.nasdaq.com',
        Referer: 'https://www.nasdaq.com/'
      },
      cf: {
        cacheTtl: 15,
        cacheEverything: true
      }
    });

    if (!res.ok) return null;
    const json = await res.json();
    const primary = json?.data?.primaryData;
    if (!primary) return null;

    const price = parseNumeric(primary.lastSalePrice);
    if (price === null) return null;

    const netChange = parseNumeric(primary.netChange) ?? 0;
    const pctChange = parseNumeric(primary.percentageChange) ?? 0;
    const prevClose = Number((price - netChange).toFixed(2));

    return {
      symbol,
      price: Number(price.toFixed(2)),
      previousClose: prevClose,
      change: Number(netChange.toFixed(2)),
      changePercent: Number(pctChange.toFixed(2)),
      dayHigh: null,
      dayLow: null,
      currency: 'USD',
      marketTime: Date.now(),
      sparkline: [],
      source: 'nasdaq'
    };
  } catch {
    return null;
  }
}

async function fetchQuote(symbol) {
  const yahoo = await fetchFromYahoo(symbol);
  if (yahoo) return yahoo;
  return fetchFromNasdaq(symbol);
}

async function handleQuotes(url) {
  const rawSymbols = (url.searchParams.get('symbols') || '').trim();
  const symbols = rawSymbols
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => ALLOWED_SYMBOL_RE.test(s))
    .slice(0, 20);

  if (symbols.length === 0) {
    return new Response(
      JSON.stringify({ error: 'Missing or invalid symbols parameter', quotes: {} }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }
    );
  }

  const results = await Promise.all(symbols.map((sym) => fetchQuote(sym)));
  const quotes = {};
  let okCount = 0;

  for (let i = 0; i < symbols.length; i++) {
    if (results[i]) {
      quotes[symbols[i]] = results[i];
      okCount++;
    }
  }

  return new Response(
    JSON.stringify({
      updatedAt: Date.now(),
      count: okCount,
      total: symbols.length,
      quotes
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=15, s-maxage=15',
        'Access-Control-Allow-Origin': '*'
      }
    }
  );
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/api/quotes' && request.method === 'GET') {
      return handleQuotes(url);
    }

    return new Response('Not Found', { status: 404 });
  }
};
