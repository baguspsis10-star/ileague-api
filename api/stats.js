const { LEAGUE_ID, fetchLeagueData } = require('../lib/httpClient');
const {
  handleCors,
  getTeamLogo,
  getPlayerPhoto,
  normalizeUrl
} = require('../lib/helpers');

function findStatList(statGroups, keywords) {
  for (const group of statGroups) {
    const header = String(group.header || '').toLowerCase();
    if (keywords.some((kw) => header.includes(kw))) {
      return (group.topThree || group.fetchAll || []).map((p, idx) => ({
        rank: p.rank || idx + 1,
        player: p.name || '',
        full_name: p.name || '',
        photo: getPlayerPhoto(p.id),
        club: p.teamName || '',
        club_logo: getTeamLogo(p.teamId),
        total: p.value ?? 0,
        profile_url: p.id ? normalizeUrl(`/id/players/${p.id}`) : null
      }));
    }
  }
  return [];
}

module.exports = async (req, res) => {
  if (handleCors(req, res)) return;

  try {
    const leagueData = await fetchLeagueData(LEAGUE_ID);
    const statGroups = leagueData?.stats?.players || [];

    const topScorers = findStatList(statGroups, ['top scorer', 'goals', 'pencetak gol', 'gol']);
    const topAssists = findStatList(statGroups, ['assist']);

    return res.status(200).json({
      success: true,
      source: 'fotmob.com',
      competition: leagueData?.details?.name || 'Super League',
      league_id: LEAGUE_ID,
      updated_at: new Date().toISOString(),
      data: {
        top_scorers: topScorers,
        top_assists: topAssists
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil statistik pemain dari FotMob',
      error: error.message
    });
  }
};
