import React from 'react';
import { render, screen, within } from '@testing-library/react';
import archivedLeagueData from '../../../Data/Sleeper Data';
import { getBowlParticipants, getBowlWeeks } from '../../../Helper Files/HelperMethods';
import LeagueData from '../../../Interfaces/LeagueData';
import ShouldHaveBeenYou from './ShouldHaveBeenYou';

test('lists only teams whose final-two-week score was lower than the Butler Bowl loser', () => {
  const source = archivedLeagueData.find((league) => league.season === '2021')!;
  const [firstButler, secondButler] = getBowlParticipants('Butler Bowl', source);
  expect(firstButler).toBeDefined();
  expect(secondButler).toBeDefined();
  const otherUsers = source.users.filter((user) =>
    user.user_id !== firstButler!.user_id && user.user_id !== secondButler!.user_id
  );
  const [lowerScoringTeam, tiedTeam, higherScoringTeam] = otherUsers;
  const scores = new Map<string, number>([
    [firstButler!.user_id, 100],
    [secondButler!.user_id, 120],
    [lowerScoringTeam.user_id, 80],
    [tiedTeam.user_id, 100],
    [higherScoringTeam.user_id, 140],
  ]);
  const weeks = getBowlWeeks('Butler Bowl', source);
  const league = {
    ...source,
    status: 'complete',
    matchupInfo: source.matchupInfo.map((entry) => weeks.includes(entry.week)
      ? {
        ...entry,
        matchups: entry.matchups.map((matchup) => {
          const userId = source.rosters.find((roster) => roster.roster_id === matchup.roster_id)?.owner_id;
          return { ...matchup, points: (scores.get(userId ?? '') ?? 200) / weeks.length };
        }),
      }
      : entry),
  } as LeagueData;

  render(<ShouldHaveBeenYou data={[league]} />);

  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('columnheader').map((header) => header.textContent))
    .toEqual(['Year', 'Player', 'Score', 'Butler', 'Butler Score']);
  expect(within(table).getAllByRole('row').slice(1).map((row) =>
    within(row).getAllByRole('cell').map((cell) => cell.textContent)
  )).toEqual([[
    '2021',
    lowerScoringTeam.metadata.team_name,
    '80.00',
    firstButler!.metadata.team_name,
    '100.00',
  ]]);

  const incomplete = {
    ...league,
    status: 'in_season',
    nflSeasonInfo: { ...league.nflSeasonInfo, season: league.season, week: weeks[0] },
  } as LeagueData;
  render(<ShouldHaveBeenYou data={[incomplete]} />);
  expect(screen.getByText(/No teams finished below/)).toBeInTheDocument();
});
