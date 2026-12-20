const axios = require('axios');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.fotmob.com';
const LEAGUE_ID = 8983;

const httpClient = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'application/json, text/html, application/xhtml+xml, */*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: `${BASE_URL}/leagues/${LEAGUE_ID}/overview/super-league`,
    'Cache-Control': 'no-cache'
  }
});

function extractNextData(html) {
  const $ = cheerio.load(html || '');
  const raw = $('#__NEXT_DATA__').html();
  if (!raw) throw new Error('Tag __NEXT_DATA__ tidak ditemukan di halaman FotMob');
  return JSON.parse(raw);
}

function findFallbackObject(pageProps, keyword) {
  const fb = pageProps?.fallback;
  if (!fb || typeof fb !== 'object') return null;
  for (const key of Object.keys(fb)) {
    if (key.includes(keyword) && fb[key] && typeof fb[key] === 'object') {
      return fb[key];
    }
  }
  return null;
}

async function fetchLeagueData(leagueId = LEAGUE_ID, tab = 'overview') {
  const errors = [];

  // 1. Coba endpoint JSON internal FotMob
  try {
    const res = await httpClient.get('/api/leagues', {
      params: { id: leagueId, ccode3: 'IDN', tab }
    });
    if (res.data && typeof res.data === 'object' && Object.keys(res.data).length > 0) {
      return res.data;
    }
  } catch (err) {
    errors.push(`api/leagues: ${err.message}`);
  }

  // 2. Fallback: parse __NEXT_DATA__ dari URL resmi tanpa /id/
  const path =
    tab === 'fixtures'
      ? `/leagues/${leagueId}/fixtures/super-league`
      : `/leagues/${leagueId}/overview/super-league`;

  try {
    const pageRes = await httpClient.get(path, {
      headers: { Accept: 'text/html,application/xhtml+xml' }
    });
    const nextData = extractNextData(pageRes.data);
    const pageProps = nextData?.props?.pageProps || {};
    return (
      findFallbackObject(pageProps, 'leagues') ||
      findFallbackObject(pageProps, 'fixtures') ||
      pageProps
    );
  } catch (err) {
    errors.push(`html(${path}): ${err.message}`);
    throw new Error(errors.join(' | '));
  }
}

async function fetchMatchDetailData(matchId, detailUrl = null) {
  const errors = [];

  // 1. Coba beberapa endpoint JSON internal FotMob
  const endpoints = ['/api/matchDetails', '/api/data/matchDetails'];
  for (const ep of endpoints) {
    try {
      const res = await httpClient.get(ep, {
        params: { matchId }
      });
      if (res.data && (res.data.general || res.data.header || res.data.content)) {
        return res.data;
      }
    } catch (err) {
      errors.push(`${ep}: ${err.message}`);
    }
  }

  // 2. Fallback: parse __NEXT_DATA__ dari URL match lengkap (jika diberikan)
  if (detailUrl) {
    try {
      const cleanUrl = String(detailUrl).split('#')[0].replace(BASE_URL, '');
      const targetPath = cleanUrl.startsWith('/') ? cleanUrl : `/${cleanUrl}`;
      const pageRes = await httpClient.get(targetPath, {
        headers: { Accept: 'text/html,application/xhtml+xml' }
      });
      const nextData = extractNextData(pageRes.data);
      const pageProps = nextData?.props?.pageProps || {};
      return (
        findFallbackObject(pageProps, 'matchDetails') ||
        (pageProps.general || pageProps.content ? pageProps : pageProps)
      );
    } catch (err) {
      errors.push(`html(${detailUrl}): ${err.message}`);
    }
  }

  throw new Error(
    errors.length > 0
      ? errors.join(' | ')
      : 'Gagal mengambil detail pertandingan. Sertakan parameter "url" FotMob lengkap.'
  );
}

module.exports = {
  httpClient,
  BASE_URL,
  LEAGUE_ID,
  fetchLeagueData,
  fetchMatchDetailData
};
```[span_0](start_span)[span_0](end_span)

Simpan di `lib/httpClient.js`, push ke GitHub, tunggu deploy Vercel selesai (**Ready**), lalu tes ulang `/api/match-detail?id=6006714&url=[https://www.fotmob.com/matches/arema-vs-isemulang-kalteng/xoqcscv4](https://www.fotmob.com/matches/arema-vs-isemulang-kalteng/xoqcscv4)`[span_1](start_span)[span_1](end_span).
