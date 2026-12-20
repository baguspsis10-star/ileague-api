const { LEAGUE_ID, fetchLeagueData } = require('../lib/httpClient');
const {
  handleCors,
  normalizeUrl,
  getTeamLogo,
  getLeagueTableRows
} = require('../lib/helpers');

module.exports = async (req, res) => {
  if (handleCors(req, res)) return;

  try {
    const leagueData = await fetchLeagueData(LEAGUE_ID);
    const rows = getLeagueTableRows(leagueData);

    const clubs = rows.map((row) => ({
      id: String(row.id),
      name: row.name || row.shortName || '',
      short_name: row.shortName || row.name || '',
      logo: getTeamLogo(row.id),
      team_photo: null,
      profile_url: normalizeUrl(row.pageUrl)
    }));

    return res.status(200).json({
      success: true,
      source: 'fotmob.com',
      competition: leagueData?.details?.name || 'Super League',
      league_id: LEAGUE_ID,
      updated_at: new Date().toISOString(),
      total: clubs.length,
      data: clubs
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar klub dari FotMob',
      error: error.message
    });
  }
};
