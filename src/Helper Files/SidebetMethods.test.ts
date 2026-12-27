import archivedLeagueData from '../Data/Sleeper Data';
import playerData from '../Data/players.json';
import LeagueData from '../Interfaces/LeagueData';
import Matchup from '../Interfaces/Matchup';
import SidebetMethods from './SidebetMethods';

const playerForPosition = (position: string): string => {
  const playerId = Object.entries(playerData)
    .find(([, player]) => player.fantasy_positions?.includes(position))?.[0];
  if (!playerId) throw new Error(`No player found for position ${position}.`);
  return playerId;
};

const makeMatchup = (
  rosterId: number,
  matchupId: number,
  points: number,
  starterId?: string,
  starterPoints = 0
): Matchup => ({
  players_points: starterId ? { [starterId]: starterPoints } : {},
  starters_points: starterId ? [starterPoints] : [],
  starters: starterId ? [starterId] : [],
  matchup_id: matchupId,
  custom_points: null,
  roster_id: rosterId,
  players: starterId ? [starterId] : [],
  points,
});

const makeLeague = (positionPlayer: string): LeagueData => {
  const source = archivedLeagueData[0];
  const users = source.users.slice(0, 4);
  const rosters = source.rosters.slice(0, 4).map((roster, index) => ({
    ...roster,
    roster_id: index + 1,
    owner_id: users[index].user_id,
    settings: { ...roster.settings, wins: 4 - index, losses: index },
  }));
  const regularWeek = (week: number, opponentPoints: number): LeagueData['matchupInfo'][number] => ({
    week,
    matchups: [
      makeMatchup(1, 1, 100), makeMatchup(2, 1, 110),
      makeMatchup(3, 2, 100), makeMatchup(4, 2, 100 + opponentPoints, positionPlayer, opponentPoints),
    ],
  });

  return {
    ...source,
    settings: { ...source.settings, playoff_week_start: 3 },
    nflSeasonInfo: { ...source.nflSeasonInfo, season: '2026', week: 4 },
    users,
    rosters,
    matchupInfo: [
      regularWeek(1, 8),
      regularWeek(2, 12),
      regularWeek(3, 6),
    ],
  };
};

it.each([
  ['ConnarEffect', 'QB'],
  ['GetRunOver', 'RB'],
  ['ReceivingLosses', 'WR'],
  ['KilledByATightEnd', 'TE'],
  ['KickedInDaBallz', 'K'],
  ['BlueBalls', 'DEF'],
] as const)('%s shows total and per-game points for regular-season and playoff sidebets', (methodName, position) => {
  const user = archivedLeagueData[0].users[2];
  const league = makeLeague(playerForPosition(position));
  const method = SidebetMethods[methodName].bind(SidebetMethods);

  const regularSeason = method(league).find((stat) => stat.user?.user_id === user.user_id);
  expect(regularSeason?.stats_display).toBe('20.00 (10.00 PPG)');
  expect(SidebetMethods.UserGamesPlayed(user, league)).toBe(2);

  const playoffs = method(league, false, true).find((stat) => stat.user?.user_id === user.user_id);
  expect(playoffs?.stats_display).toBe('6.00 (6.00 PPG)');
  expect(SidebetMethods.UserGamesPlayed(user, league, false, true)).toBe(1);
});

it('shows N/A for a position average when no games were played', () => {
  const league = makeLeague(playerForPosition('QB'));
  const noGames = { ...league, matchupInfo: [] };
  const stat = SidebetMethods.ConnarEffect(noGames)[0];

  expect(stat.stats_display).toBe('0.00 (N/A PPG)');
});
