const { fetchMatchDetailData } = require('../lib/httpClient');
const {
  handleCors,
  extractMatchId,
  getTeamLogo,
  formatJakartaDateTime
} = require('../lib/helpers');

function mapEventType(ev) {
  const type = String(ev.type || '').toLowerCase();
  if (ev.ownGoal) return 'OWN_GOAL';
  if (type === 'goal') return 'GOAL';
  if (type === 'card') {
    const card = String(ev.card || '').toLowerCase();
    return card.includes('red') ? 'RED_CARD' : 'YELLOW_CARD';
  }
  if (type === 'substitution') return 'SUBSTITUTION';
  if (type === 'missedpenalty') return 'MISSED_PENALTY';
  return type ? type.toUpperCase() : 'EVENT';
}

function cleanLiveTime(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/'+/g, '').trim();
  return cleaned || null;
}

function parseSideLineup(sideData) {
  if (!sideData) return { formation: '', starting: [], substitutes: [] };

  const starterRows = Array.isArray(sideData.starters) ? sideData.starters : [];
  const starting = starterRows.map((p) => ({
    id: p.id ? String(p.id) : null,
    number: p.shirtNumber ? String(p.shirtNumber) : '',
    name: p.name || '',
    position: p.positionStringShort || p.role || ''
  }));

  const subRows = Array.isArray(sideData.subs) ? sideData.subs : [];
  const substitutes = subRows.map((p) => ({
    id: p.id ? String(p.id) : null,
    number: p.shirtNumber ? String(p.shirtNumber) : '',
    name: p.name || '',
    position: p.positionStringShort || p.role || ''
  }));

  return {
    formation: sideData.formation || '',
    starting,
    substitutes
  };
}

module.exports = async (req, res) => {
  if (handleCors(req, res)) return;

  const { id, url, debug } = req.query || {};
  const matchId = extractMatchId(id || url);

  if (!matchId) {
    return res.status(400).json({
      success: false,
      message: 'Parameter "id" atau "url" FotMob yang valid wajib diisi.'
    });
  }

  try {
    const data = await fetchMatchDetailData(matchId, url || null);
    const general = data.general || {};
    const header = data.header || {};
    const content = data.content || {};
    const infoBox = content?.matchFacts?.infoBox || {};

    if (debug === '1') {
      return res.status(200).json({
        success: true,
        top_level_keys: Object.keys(data || {}),
        content_keys: Object.keys(content || {}),
        stats_keys: content?.stats ? Object.keys(content.stats) : null,
        stats_sample: content?.stats || null
      });
    }

    const homeTeam = general.homeTeam || header?.teams?.[0] || {};
    const awayTeam = general.awayTeam || header?.teams?.[1] || {};
    const { date, time } = formatJakartaDateTime(
      general.matchTimeUTCDate || header?.status?.utcTime
    );

    const statusObj = header?.status || {};
    const matchStatus =
      statusObj.ongoing || (statusObj.started && !statusObj.finished)
        ? 'live'
        : statusObj.finished
        ? 'finished'
        : 'upcoming';

    const rawEvents = content?.matchFacts?.events?.events || [];
    const events = rawEvents
      .filter((ev) => !['half', 'addedtime'].includes(String(ev.type || '').toLowerCase()))
      .map((ev) => {
        const minute = ev.overloadTime
          ? `${ev.time}+${ev.overloadTime}'`
          : ev.time
          ? `${ev.time}'`
          : '';
        const player =
          ev.player?.name ||
          ev.fullName ||
          (ev.swap?.map((s) => s.name).join(' ↔ ') || '');

        return {
          minute,
          team: ev.isHome ? 'home' : 'away',
          type: mapEventType(ev),
          player
        };
      });

    const statistics = [];
    const statPeriods =
      content?.stats?.Periods?.All?.stats ||
      content?.stats?.all?.stats ||
      content?.stats?.Periods?.FirstHalf?.stats ||
      [];

    for (const group of statPeriods) {
      for (const s of group.stats || []) {
        if (!s.title || !Array.isArray(s.stats)) continue;
        statistics.push({
          label: s.title,
          home: s.stats[0] ?? '0',
          away: s.stats[1] ?? '0'
        });
      }
    }

    const lineupObj = content?.lineup || {};
    const lineups =
      lineupObj.homeTeam || lineupObj.awayTeam
        ? {
            home: parseSideLineup(lineupObj.homeTeam),
            away: parseSideLineup(lineupObj.awayTeam)
          }
        : null;

    return res.status(200).json({
      success: true,
      source: 'fotmob.com',
      updated_at: new Date().toISOString(),
      data: {
        id: String(matchId),
        date,
        kickoff: time ? `${time} WIB` : null,
        status: matchStatus,
        live_time: cleanLiveTime(statusObj?.liveTime?.short),
        venue: infoBox?.Stadium?.name || null,
        referee: infoBox?.Referee?.text || null,
        attendance: infoBox?.Attendance ? String(infoBox.Attendance) : null,
        home: {
          id: homeTeam.id ? String(homeTeam.id) : null,
          name: homeTeam.name || '',
          logo: getTeamLogo(homeTeam.id),
          score: header?.teams?.[0]?.score ?? null
        },
        away: {
          id: awayTeam.id ? String(awayTeam.id) : null,
          name: awayTeam.name || '',
          logo: getTeamLogo(awayTeam.id),
          score: header?.teams?.[1]?.score ?? null
        },
        events,
        statistics,
        lineups
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil detail pertandingan dari FotMob',
      error: error.message
    });
  }
};
