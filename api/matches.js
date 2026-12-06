const axios = require('axios');
const cheerio = require('cheerio');

const BASE_URL = 'https://ileague.id';
const COMPETITION = 'BRI_SUPER_LEAGUE_2026-27';

function cleanText(str) {
  return String(str || '').replace(/\s+/g, ' ').trim();
}

function normalizeUrl(url) {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return `${BASE_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function getTodayJakartaISO() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function extractMatchId(href) {
  if (!href) return null;
  const cleanHref = String(href).split('#')[0].split('?')[0];
  const idx = cleanHref.indexOf(`${COMPETITION}/`);
  if (idx !== -1) {
    const rest = cleanHref.slice(idx + COMPETITION.length + 1).replace(/^\/+|\/+$/g, '');
    if (rest.split('/').length >= 3) return rest;
  }
  return null;
}

async function fetchHtml(path) {
  const res = await axios.get(`${BASE_URL}${path}`, {
    timeout: 8000,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: BASE_URL
    }
  });
  return res.data || '';
}

function detectCurrentWeek(html) {
  const $ = cheerio.load(html || '');

  // Cek opsi dropdown/select pekan yang terpilih (selected)
  const selectedOpt = $('select option[selected]').first();
  if (selectedOpt.length) {
    const num = parseInt(cleanText(selectedOpt.text()).replace(/\D/g, ''), 10);
    if (num >= 1 && num <= 38) return num;
  }

  // Cek teks heading / tombol aktif seperti "Pekan 14" atau "Week 14"
  const bodyText = cleanText($('body').text());
  const weekMatch = bodyText.match(/\b(?:pekan|week|matchweek)\s*(\d{1,2})\b/i);
  if (weekMatch) {
    const num = parseInt(weekMatch[1], 10);
    if (num >= 1 && num <= 38) return num;
  }

  return null;
}

function findMatchCard($, el) {
  let card = $(el);
  for (let i = 0; i < 6; i++) {
    const parent = card.parent();
    if (!parent.length || parent.is('body, main, section')) break;

    const uniqueIds = new Set();
    parent.find(`a[href*="/${COMPETITION}/"]`).each((__, a) => {
      const mId = extractMatchId($(a).attr('href'));
      if (mId) uniqueIds.add(mId);
    });

    const logoCount = parent
      .find('img[src*="/uploads/images/logo/"]')
      .filter((__, img) => !($(img).attr('src') || '').includes('competition-logo')).length;

    if (uniqueIds.size > 1 || logoCount > 2) break;
    card = parent;
  }
  return card;
}

function extractScoresFromCard($, card, cardText, href, dateStr, todayIso) {
  const timeMatch = cardText.match(/\b(\d{1,2}:\d{2})\b/);
  const isLive = /\bLIVE\b/i.test(cardText);
  const isPastDate = Boolean(dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && dateStr < todayIso);
  const isFutureDate = Boolean(dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && dateStr > todayIso);

  if (isFutureDate && !isLive) {
    return {
      status: 'upcoming',
      time: timeMatch ? timeMatch[1] : null,
      homeScore: null,
      awayScore: null
    };
  }

  const sanitizedText = cardText
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ');

  let homeScore = null;
  let awayScore = null;

  const combinedMatch = sanitizedText.match(/\b(\d{1,2})\s*[-:]\s*(\d{1,2})\b/);
  if (combinedMatch) {
    homeScore = parseInt(combinedMatch[1], 10);
    awayScore = parseInt(combinedMatch[2], 10);
  }

  if (homeScore === null || awayScore === null) {
    const standaloneNums = [];
    card.find('span, div, p, strong, b, td, h3, h4, h5').each((_, node) => {
      if ($(node).children().length > 0) return;
      const t = cleanText($(node).text());
      if (/^\d{1,2}$/.test(t)) {
        const val = parseInt(t, 10);
        if (val >= 0 && val <= 15) {
          standaloneNums.push(val);
        }
      }
    });

    if (standaloneNums.length >= 2) {
      homeScore = standaloneNums[0];
      awayScore = standaloneNums[1];
    }
  }

  if (isLive) {
    return {
      status: 'live',
      time: timeMatch ? timeMatch[1] : null,
      homeScore: homeScore !== null ? homeScore : 0,
      awayScore: awayScore !== null ? awayScore : 0
    };
  }

  if (href.includes('/result/') || isPastDate || (homeScore !== null && awayScore !== null && !timeMatch)) {
    return {
      status: 'finished',
      time: timeMatch ? timeMatch[1] : null,
      homeScore,
      awayScore
    };
  }

  return {
    status: 'upcoming',
    time: timeMatch ? timeMatch[1] : null,
    homeScore: null,
    awayScore: null
  };
}

function parseFixturesHtml(html, weekNum, todayIso) {
  const $ = cheerio.load(html || '');
  const matches = [];
  const seen = new Set();

  $(`a[href*="/${COMPETITION}/"]`).each((_, el) => {
    const href = $(el).attr('href') || '';
    if (href.includes('/index/') || href.includes('/clubs/')) return;

    const matchId = extractMatchId(href);
    if (!matchId || seen.has(matchId)) return;

    const parts = matchId.split('/');
    if (parts.length < 3) return;
    seen.add(matchId);

    const dateStr = parts[0];
    const homeName = parts[1].replace(/_+/g, ' ').trim();
    const awayName = parts[2].replace(/_+/g, ' ').trim();

    const card = findMatchCard($, el);
    const cardText = cleanText(card.text());

    const logos = [];
    card.find('img').each((__, img) => {
      const src = normalizeUrl($(img).attr('data-src') || $(img).attr('src'));
      if (src && src.includes('/uploads/images/logo/') && !src.includes('competition-logo')) {
        if (!logos.includes(src)) logos.push(src);
      }
    });

    const parsed = extractScoresFromCard($, card, cardText, href, dateStr, todayIso);

    matches.push({
      id: matchId,
      week: weekNum,
      date: dateStr,
      time: parsed.time,
      status: parsed.status,
      home: {
        name: homeName,
        logo: logos[0] || null,
        score: parsed.homeScore
      },
      away: {
        name: awayName,
        logo: logos[1] || null,
        score: parsed.awayScore
      },
      detail_url: normalizeUrl(href)
    });
  });

  return matches;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const { week, status } = req.query || {};
    const todayIso = getTodayJakartaISO();

    if (week) {
      const weekNum = parseInt(week, 10);
      const html = await fetchHtml(`/fixtures/index/${COMPETITION}/${weekNum}/0`);
      const list = parseFixturesHtml(html, weekNum, todayIso);
      const filtered = status
        ? list.filter((m) => m.status === String(status).toLowerCase())
        : list;

      return res.status(200).json({
        success: true,
        source: 'ileague.id',
        competition: COMPETITION,
        week: weekNum,
        updated_at: new Date().toISOString(),
        total: filtered.length,
        data: filtered
      });
    }

    // 1. Ambil halaman default jadwal untuk mendeteksi pekan aktif otomatis
    const defaultHtml = await fetchHtml(`/fixtures/index/${COMPETITION}`);
    const currentWeek = detectCurrentWeek(defaultHtml);
    const defaultMatches = parseFixturesHtml(defaultHtml, currentWeek, todayIso);

    const merged = [];
    const seenIds = new Set();

    const addUniqueMatches = (list) => {
      for (const m of list) {
        if (!seenIds.has(m.id)) {
          seenIds.add(m.id);
          merged.push(m);
        }
      }
    };

    // 2. Jika pekan aktif terdeteksi, ambil 1 pekan sebelumnya & 1 pekan berikutnya secara paralel
    if (currentWeek) {
      const tasks = [];

      if (currentWeek > 1) {
        const prevWeek = currentWeek - 1;
        tasks.push(
          fetchHtml(`/fixtures/index/${COMPETITION}/${prevWeek}/0`).then((html) =>
            parseFixturesHtml(html, prevWeek, todayIso)
          )
        );
      } else {
        tasks.push(Promise.resolve([]));
      }

      tasks.push(Promise.resolve(defaultMatches));

      if (currentWeek < 34) {
        const nextWeek = currentWeek + 1;
        tasks.push(
          fetchHtml(`/fixtures/index/${COMPETITION}/${nextWeek}/0`).then((html) =>
            parseFixturesHtml(html, nextWeek, todayIso)
          )
        );
      } else {
        tasks.push(Promise.resolve([]));
      }

      const [prevRes, currRes, nextRes] = await Promise.allSettled(tasks);

      if (prevRes.status === 'fulfilled') addUniqueMatches(prevRes.value);
      if (currRes.status === 'fulfilled') addUniqueMatches(currRes.value);
      if (nextRes.status === 'fulfilled') addUniqueMatches(nextRes.value);
    } else {
      addUniqueMatches(defaultMatches);
    }

    const filtered = status
      ? merged.filter((m) => m.status === String(status).toLowerCase())
      : merged;

    return res.status(200).json({
      success: true,
      source: 'ileague.id',
      competition: COMPETITION,
      week: currentWeek,
      updated_at: new Date().toISOString(),
      total: filtered.length,
      data: filtered
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil jadwal pertandingan dari ileague.id',
      error: error.message
    });
  }
};
