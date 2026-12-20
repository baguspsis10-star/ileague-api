const { LEAGUE_ID, fetchLeagueData, fetchMatchDetailData } = require('../lib/httpClient');
const {
  handleCors,
  normalizeUrl,
  getTeamLogo,
  formatJakartaDateTime
} = require('../lib/helpers');

function extractAllMatches(data) {
  if (!data || typeof data !== 'object') return [];

  const candidates = [
    data?.fixtures?.allMatches,
    data?.fixtures?.data?.allMatches,
    data?.matches?.allMatches,
    data?.matches?.data?.allMatches,
    data?.overview?.matches?.allMatches,
    data?.overview?.fixtures?.allMatches,
    data?.allMatches
  ];

  for (const list of candidates) {
    if (Array.isArray(list) && list.length > 0) return list;
  }

  // Jika data fixtures berupa array langsung
  if (Array.isArray(data?.fixtures) && data.fixtures.length > 0) {
    return data.fixtures;
  }

  return [];
}

function mapMatchStatus(statusObj = {}) {
  if (statusObj.ongoing || (statusObj.started && !statusObj.finished)) return 'live';
  if (statusObj.finished) return 'finished';
  return 'upcoming';
}

function parseScore(match) {
  if (typeof match?.home?.score === 'number' && typeof match?.away?.score === 'number') {
    return { homeScore: match.home.score, awayScore: match.away.score };
  }
  const scoreStr = match?.status?.scoreStr || '';
  const m = scoreStr.match(/(\d+)\s*[-:]\s*(\d+)/);
  if (m) {
    return {
      homeScore: parseInt(m[1], 10),
      awayScore: parseInt(m[2], 10)
    };
  }
  return { homeScore: null, awayScore: null };
}

function cleanLiveTime(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/'+/g, '').trim();
  return cleaned || null;
}

module.exports = async (req, res) => {
  if (handleCors(req, res)) return;

  try {
    const { week, status, debug } = req.query || {};

    let leagueData = await fetchLeagueData(LEAGUE_ID, 'fixtures');
    let allMatches = extractAllMatches(leagueData);

    if (allMatches.length === 0) {
      leagueData = await fetchLeagueData(LEAGUE_ID, 'overview');
      allMatches = extractAllMatches(leagueData);
    }

    if (debug === '1') {
      return res.status(200).json({
        success: true,
        top_level_keys: Object.keys(leagueData || {}),
        fixtures_keys:
          leagueData?.fixtures && typeof leagueData.fixtures === 'object'
            ? Object.keys(leagueData.fixtures)
            : [],
        matches_keys:
          leagueData?.matches && typeof leagueData.matches === 'object'
            ? Object.keys(leagueData.matches)
            : [],
        total_found: allMatches.length,
        sample_match: allMatches[0] || null
      });
    }

    const mapped = allMatches.map((m) => {
      const utcTime = m?.status?.utcTime || null;
      const { date, time } = formatJakartaDateTime(utcTime);
      const matchStatus = mapMatchStatus(m.status);
      const { homeScore, awayScore } = parseScore(m);
      const roundVal = m.round ?? m.roundName ?? null;
      const roundNum = roundVal !== null ? parseInt(roundVal, 10) : NaN;

      return {
        id: String(m.id),
        week: Number.isNaN(roundNum) ? roundVal : roundNum,
        date,
        time,
        status: matchStatus,
        live_time: cleanLiveTime(m?.status?.liveTime?.short),
        home: {
          id: m?.home?.id ? String(m.home.id) : null,
          name: m?.home?.name || m?.home?.shortName || '',
          logo: getTeamLogo(m?.home?.id),
          score: matchStatus === 'upcoming' ? null : homeScore
        },
        away: {
          id: m?.away?.id ? String(m.away.id) : null,
          name: m?.away?.name || m?.away?.shortName || '',
          logo: getTeamLogo(m?.away?.id),
          score: matchStatus === 'upcoming' ? null : awayScore
        },
        detail_url: normalizeUrl(m.pageUrl)
      };
    });

    // Sinkronkan skor & live_time langsung dari detail pertandingan untuk laga yang sedang live
    const liveMatches = mapped.filter((m) => m.status === 'live');
    if (liveMatches.length > 0 && liveMatches.length <= 6) {
      await Promise.allSettled(
        liveMatches.map(async (m) => {
          try {
            const detail = await fetchMatchDetailData(m.id, m.detail_url);
            const header = detail?.header || {};
            const statusObj = header?.status || {};

            if (header?.teams?.[0]?.score !== undefined) {
              m.home.score = header.teams[0].score;
            }
            if (header?.teams?.[1]?.score !== undefined) {
              m.away.score = header.teams[1].score;
            }
            const freshTime = cleanLiveTime(statusObj?.liveTime?.short);
            if (freshTime) m.live_time = freshTime;

            if (statusObj.finished) m.status = 'finished';
          } catch (_) {
            // Jika detail gagal, biarkan pakai data dari daftar liga
          }
        })
      );
    }

    let filtered = mapped;

    if (week) {
      filtered = filtered.filter((m) => String(m.week) === String(week));
    }

    if (status) {
      const targetStatus = String(status).toLowerCase();
      filtered = filtered.filter((m) => m.status === targetStatus);
    }

    return res.status(200).json({
      success: true,
      source: 'fotmob.com',
      competition: leagueData?.details?.name || 'Super League',
      league_id: LEAGUE_ID,
      week: week ? parseInt(week, 10) || week : null,
      updated_at: new Date().toISOString(),
      total: filtered.length,
      data: filtered
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil jadwal pertandingan dari FotMob',
      error: error.message
    });
  }
};
