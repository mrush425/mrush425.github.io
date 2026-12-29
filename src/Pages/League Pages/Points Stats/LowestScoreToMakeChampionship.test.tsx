import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import archivedLeagueData from '../../../Data/Sleeper Data';
import { getUserSeasonPlace } from '../../../Helper Files/HelperMethods';
import LeagueData from '../../../Interfaces/LeagueData';
import LowestScoreToMakeChampionship from './LowestScoreToMakeChampionship';
import PointsStats from '../PointsStats';

const source = archivedLeagueData.find(league => league.season === '2021')!;

const makeSeason = (year: string, firstRound: number[], secondRound: number[]): LeagueData => {
  const start = source.settings.playoff_week_start;
  return {
    ...source,
    season: year,
    matchupInfo: source.matchupInfo.map(info => {
      const scores = info.week === start ? firstRound : info.week === start + 1 ? secondRound : undefined;
      if (!scores) return info;
      return {
        ...info,
        matchups: info.matchups.map(matchup => {
          const roster = source.rosters.find(item => item.roster_id === matchup.roster_id)!;
          const seed = getUserSeasonPlace(roster.owner_id, source);
          return seed >= 1 && seed <= 6 ? { ...matchup, points: scores[seed - 1] } : matchup;
        }),
      };
    }),
  };
};

const rows = () => within(screen.getAllByRole('table')[0]).getAllByRole('row').slice(1)
  .map(row => within(row).getAllByRole('cell').map(cell => cell.textContent?.replace(' 🏆', '') ?? ''));

test('uses the playoff bracket winners and ranks the lower finalist score for each year', () => {
  const otherYear = makeSeason('2020', [0, 0, 80, 90, 100, 110], [105, 75, 999, 999, 95, 85]);
  render(<LowestScoreToMakeChampionship data={[source, otherYear]} />);
  expect(rows()).toEqual([
    ['Alex (2)', '2020', '85.00', 'Beau', '75.00'],
    ['John (2)', '2021', '118.28', "De'", '112.76'],
  ]);
});

test('keeps both finalists when their winning scores are equal and applies the years filter afterward', () => {
  const tied = makeSeason('2021', [0, 0, 100, 100, 50, 50], [120, 120, 90, 80, 0, 0]);
  const { rerender } = render(<LowestScoreToMakeChampionship data={[tied]} />);
  expect(rows()).toEqual([
    ['Beau (1)', '2021', '120.00', 'Nockerts', '90.00'],
    ['John (1)', '2021', '120.00', "De'", '80.00'],
  ]);
  rerender(<LowestScoreToMakeChampionship data={[tied]} minYears={3} />);
  expect(screen.getByText('No qualifying championship scores found.')).toBeInTheDocument();
});

test('does not replace a filtered-out lower finalist with the higher finalist', () => {
  const higherFinalist = source.users.find(user => user.metadata.team_name === 'Nockerts')!;
  const anotherYear = { ...source, season: '2022', users: [higherFinalist], status: 'in_season',
    nflSeasonInfo: { ...source.nflSeasonInfo, season: '2022', week: 1 } };
  render(<LowestScoreToMakeChampionship data={[source, anotherYear]} minYears={2} />);
  expect(screen.getByText('No qualifying championship scores found.')).toBeInTheDocument();
});

test('marks only the completed Troll Bowl winner with an explanatory trophy', () => {
  const championshipWeek = source.settings.playoff_week_start + 2;
  const winner = {
    ...source,
    matchupInfo: source.matchupInfo.map(info => info.week !== championshipWeek ? info : {
      ...info,
      matchups: info.matchups.map(matchup => {
        const owner = source.rosters.find(roster => roster.roster_id === matchup.roster_id)?.owner_id;
        const user = source.users.find(item => item.user_id === owner);
        return user?.metadata.team_name === 'John' ? { ...matchup, points: 140 } : matchup;
      }),
    }),
  };
  const { rerender } = render(<LowestScoreToMakeChampionship data={[winner]} />);
  const trophy = screen.getByRole('img', { name: 'Troll Bowl champion' });
  expect(trophy).toHaveAttribute('title', 'Won the Troll Bowl this year');
  expect(trophy.closest('td')).toHaveTextContent('John (1)');

  rerender(<LowestScoreToMakeChampionship data={[source]} />);
  expect(screen.queryByRole('img', { name: 'Troll Bowl champion' })).not.toBeInTheDocument();

  const active = { ...winner, status: 'in_season',
    nflSeasonInfo: { ...winner.nflSeasonInfo, season: winner.season, week: championshipWeek } };
  rerender(<LowestScoreToMakeChampionship data={[active]} />);
  expect(screen.queryByRole('img', { name: 'Troll Bowl champion' })).not.toBeInTheDocument();

  const missing = { ...winner, matchupInfo: winner.matchupInfo.filter(info => info.week !== championshipWeek) };
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  rerender(<LowestScoreToMakeChampionship data={[missing]} />);
  expect(screen.queryByRole('img', { name: 'Troll Bowl champion' })).not.toBeInTheDocument();
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('scores are missing'));
  warning.mockRestore();
});

test('shows the selected semifinal matchup and updates it when a row is selected', () => {
  const otherYear = makeSeason('2020', [0, 0, 80, 90, 100, 110], [105, 75, 999, 999, 95, 85]);
  const { rerender } = render(<LowestScoreToMakeChampionship data={[source, otherYear]} />);
  expect(screen.getByRole('heading', { name: 'Alex vs Beau — Week 16, 2020' })).toBeInTheDocument();
  const matchup = screen.getAllByRole('table')[1];
  expect(within(matchup).getByText('85.00')).toBeInTheDocument();
  expect(within(matchup).getByText('75.00')).toBeInTheDocument();

  fireEvent.click(screen.getByText('John (2)'));
  expect(screen.getByRole('heading', { name: "John vs De' — Week 16, 2021" })).toBeInTheDocument();
  expect(within(screen.getAllByRole('table')[1]).getByText('112.76')).toBeInTheDocument();

  rerender(<LowestScoreToMakeChampionship data={[otherYear]} />);
  expect(screen.getByRole('heading', { name: 'Alex vs Beau — Week 16, 2020' })).toBeInTheDocument();
});

test('sorts each column in both directions without changing the selected matchup', () => {
  const otherYear = makeSeason('2020', [0, 0, 80, 90, 100, 110], [105, 75, 999, 999, 95, 85]);
  const thirdYear = makeSeason('2019', [0, 0, 100, 50, 100, 50], [160, 130, 131, 0, 50, 0]);
  render(<LowestScoreToMakeChampionship data={[source, otherYear, thirdYear]} />);

  const cases: [string, string[], string[]][] = [
    ['Team (Years)', ['Alex', 'John', 'Nockerts'], ['Nockerts', 'John', 'Alex']],
    ['Year', ['Nockerts', 'Alex', 'John'], ['John', 'Alex', 'Nockerts']],
    ['Opponent', ['Alex', 'Nockerts', 'John'], ['John', 'Alex', 'Nockerts']],
    ['Opp Score', ['Alex', 'John', 'Nockerts'], ['Nockerts', 'John', 'Alex']],
    ['Points', ['Alex', 'John', 'Nockerts'], ['Nockerts', 'John', 'Alex']],
  ];
  for (const [label, ascending, descending] of cases) {
    const button = screen.getByRole('button', { name: new RegExp(`^${label.replace(/[()]/g, '\\$&')}`) });
    fireEvent.click(button);
    expect(rows().map(row => row[0])).toEqual(ascending.map(name => `${name} (3)`));
    expect(button.closest('th')).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(button);
    expect(rows().map(row => row[0])).toEqual(descending.map(name => `${name} (3)`));
    expect(button.closest('th')).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getByRole('heading', { name: 'Alex vs Beau — Week 16, 2020' })).toBeInTheDocument();
  }
});

test('opens a selected matchup on mobile and returns to the list', () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 });
  const { container, unmount } = render(<LowestScoreToMakeChampionship data={[source]} />);
  expect(container.querySelector('.detail-pane-wrapper')).toHaveClass('mobile-hidden');
  fireEvent.click(screen.getByText('John (1)'));
  expect(container.querySelector('.main-table-pane')).toHaveClass('mobile-hidden');
  expect(screen.getByRole('heading', { name: "John vs De' — Week 16, 2021" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /back to list/i }));
  expect(container.querySelector('.detail-pane-wrapper')).toHaveClass('mobile-hidden');
  unmount();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});

test('excludes active and future rounds, missing scores, and unresolved tied games', () => {
  const secondWeek = source.settings.playoff_week_start + 1;
  const active = { ...source, status: 'in_season', nflSeasonInfo: { ...source.nflSeasonInfo, season: source.season, week: secondWeek } };
  const future = { ...active, nflSeasonInfo: { ...active.nflSeasonInfo, week: secondWeek - 1 } };
  const missing = { ...source, matchupInfo: source.matchupInfo.filter(info => info.week !== secondWeek) };
  const tied = makeSeason('2021', [0, 0, 100, 100, 50, 50], [120, 120, 120, 80, 0, 0]);
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  render(<LowestScoreToMakeChampionship data={[active, future, missing, tied]} />);
  expect(screen.getByText('No qualifying championship scores found.')).toBeInTheDocument();
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('scores are missing'));
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('matchup is tied'));
  warning.mockRestore();
});

test('is available in the points stats picker', () => {
  render(<MemoryRouter><PointsStats data={[source]} /></MemoryRouter>);
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: String(Array.from(screen.getByRole('combobox').querySelectorAll('option'))
      .findIndex(option => option.textContent === 'Lowest Score to Make the Championship')) },
  });
  expect(rows()).toEqual([['John (1)', '2021', '118.28', "De'", '112.76']]);
});
