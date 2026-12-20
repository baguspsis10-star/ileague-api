const axios = require('axios');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.fotmob.com';
const LEAGUE_ID = 8983;
const LEAGUE_OVERVIEW_PATH = `/id/leagues/${LEAGUE_ID}/overview/super-league`;

const httpClient = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    Accept: 'application/json, text/html, application/xhtml+xml, */*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: `${BASE_URL}${LEAGUE_OVERVIEW_PATH}`,
    'Cache-Control': 'no-cache'
  }
});

function extractNextData(html) {
  const $ = cheerio.load(html || '');
  const raw = $('#__NEXT_DATA__').html();
  if (!raw) throw new Error('Tag __NEXT_DATA__ tidak ditemukan di halaman FotMob');
  return JSON.parse(raw);
}

async function fetchLeagueData(leagueId = LEAGUE_ID, tab = 'overview') {
  // 1. Coba endpoint JSON internal FotMob
  try {
    const res = await httpClient.get('/api/leagues', {
      params: { id: leagueId, ccode3: 'IDN', tab }
    });
    if (res.data && (res.data.table || res.data.matches || res.data.fixtures || res.data.details)) {
      return res.data;
    }
  } catch (_) {
    // lanjut ke fallback HTML __NEXT_DATA__
  }

  // 2. Fallback: parse __NEXT_DATA__ sesuai tab
  const path =
    tab === 'fixtures'
      ? `/id/leagues/${leagueId}/fixtures/super-league`
      : `/id/leagues/${leagueId}/overview/super-league`;

  const pageRes = await httpClient.get(path, {
    headers: { Accept: 'text/html,application/xhtml+xml' }
  });
  const nextData = extractNextData(pageRes.data);
  const pageProps = nextData?.props?.pageProps || {};
  return (
    pageProps.fallback?.[`/api/leagues?id=${leagueId}`] ||
    pageProps.fallback?.[`/api/leagues?id=${leagueId}&tab=${tab}`] ||
    pageProps
  );
}

async function fetchMatchDetailData(matchId) {
  // 1. Coba endpoint JSON internal FotMob
  try {
    const res = await httpClient.get('/api/matchDetails', {
      params: { matchId }
    });
    if (res.data && res.data.general) {
      return res.data;
    }
  } catch (_) {
    // lanjut ke fallback HTML __NEXT_DATA__
  }

  // 2. Fallback: parse __NEXT_DATA__ dari halaman match
  const pageRes = await httpClient.get(`/id/matches/${matchId}`, {
    headers: { Accept: 'text/html,application/xhtml+xml' }
  });
  const nextData = extractNextData(pageRes.data);
  return nextData?.props?.pageProps || {};
}

module.exports = {
  httpClient,
  BASE_URL,
  LEAGUE_ID,
  fetchLeagueData,
  fetchMatchDetailData
};
