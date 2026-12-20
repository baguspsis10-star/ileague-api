const { LEAGUE_ID, fetchLeagueData } = require('../lib/httpClient');
const {
  handleCors,
  normalizeUrl,
  getTeamLogo,
  formatJakartaDateTime
} = require('../lib/helpers');

function mapMatchStatus(statusObj = {}) {
  if (statusObj.ongoing || statusObj.started && !statusObj.finished) return 'live';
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

module.exports = async (req, res) => {
  if (handleCors(req, res)) return;

  try {
    const { week, status } = req.query || {};
    const leagueData = await fetchLeagueData(LEAGUE_ID);
    const allMatches = leagueData?.matches?.allMatches || [];

    const mapped = allMatches.map((m) => {
      const utcTime = m?.status?.utcTime || null;
      const { date, time } = formatJakartaDateTime(utcTime);
      const matchStatus = mapMatchStatus(m.status);
      const { homeScore, awayScore } = parseScore(m);
      const roundNum = m.round ? parseInt(m.round, 10) : null;

      return {
        id: String(m.id),
        week: Number.isNaN(roundNum) ? m.roundName || null : roundNum,
        date,
        time,
        status: matchStatus,
        live_time: m?.status?.liveTime?.short || null,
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
