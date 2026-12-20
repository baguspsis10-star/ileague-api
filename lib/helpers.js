const { BASE_URL } = require('./httpClient');

function normalizeUrl(url) {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return `${BASE_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function getTeamLogo(teamId) {
  if (!teamId) return null;
  return `https://images.fotmob.com/image_resources/logo/teamlogo/${teamId}.png`;
}

function getPlayerPhoto(playerId) {
  if (!playerId) return null;
  return `https://images.fotmob.com/image_resources/playerimages/${playerId}.png`;
}

function cleanText(text) {
  if (!text) return '';
  return String(text).replace(/\s+/g, ' ').trim();
}

function handleCors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  return false;
}

function extractMatchId(input) {
  if (!input) return null;
  const str = String(input).trim();
  if (/^\d+$/.test(str)) return str;
  const hashMatch = str.match(/#(\d+)/);
  if (hashMatch) return hashMatch[1];
  const urlMatch = str.match(/\/matches\/[^/]+\/(\d+)/) || str.match(/(\d{6,})/);
  return urlMatch ? urlMatch[1] : null;
}

function formatJakartaDateTime(isoString) {
  if (!isoString) return { date: null, time: null };
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return { date: null, time: null };

  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(dt);

  const time = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
    .format(dt)
    .replace('.', ':');

  return { date, time };
}

function getLeagueTableRows(leagueData) {
  const tableEntry = leagueData?.table?.[0];
  return tableEntry?.data?.table?.all || tableEntry?.data?.all || [];
}

module.exports = {
  normalizeUrl,
  getTeamLogo,
  getPlayerPhoto,
  cleanText,
  handleCors,
  extractMatchId,
  formatJakartaDateTime,
  getLeagueTableRows
};
