const { LEAGUE_ID, fetchLeagueData } = require('../lib/httpClient');
const { handleCors, getTeamLogo, getLeagueTableRows } = require('../lib/helpers');

module.exports = async (req, res) => {
  if (handleCors(req, res)) return;

  try {
    const leagueData = await fetchLeagueData(LEAGUE_ID);
    const rows = getLeagueTableRows(leagueData);
    const teamFormMap = leagueData?.table?.[0]?.teamForm || {};

    const standings = rows.map((row, idx) => {
      const [gfRaw, gaRaw] = String(row.scoresStr || '0-0')
        .split('-')
        .map((n) => parseInt(n.trim(), 10));

      const goalsFor = Number.isNaN(gfRaw) ? 0 : gfRaw;
      const goalsAgainst = Number.isNaN(gaRaw) ? 0 : gaRaw;

      const rawForm = teamFormMap[String(row.id)] || [];
      const form = rawForm
        .map((item) => {
          const val = String(item.resultString || '').toUpperCase();
          return ['W', 'D', 'L'].includes(val) ? val : null;
        })
        .filter(Boolean)
        .slice(-5);

      return {
        rank: row.idx || idx + 1,
        club_id: String(row.id),
        club: row.name || row.shortName || '',
        logo: getTeamLogo(row.id),
        played: row.played ?? 0,
        win: row.wins ?? 0,
        draw: row.draws ?? 0,
        loss: row.losses ?? 0,
        goals_for: goalsFor,
        goals_against: goalsAgainst,
        goal_difference: row.goalConDiff ?? goalsFor - goalsAgainst,
        points: row.pts ?? 0,
        form
      };
    });

    return res.status(200).json({
      success: true,
      source: 'fotmob.com',
      competition: leagueData?.details?.name || 'Super League',
      league_id: LEAGUE_ID,
      updated_at: new Date().toISOString(),
      total: standings.length,
      data: standings
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil klasemen dari FotMob',
      error: error.message
    });
  }
};
