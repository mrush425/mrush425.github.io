import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import archivedLeagueData from '../../../Data/Sleeper Data';
import { getBowlWinner, getUserSeasonPlace } from '../../../Helper Files/HelperMethods';
import WinningSeed from './WinningSeed';

const season = archivedLeagueData.find(league => league.season === '2021')!;

test('shows every requested seed range, win counts, and the selected seed winners', () => {
  render(<WinningSeed data={[season]} />);
  const bowlSelect = screen.getByLabelText('Bowl');
  const bowls: [string, number, number][] = [
    ['Troll Bowl', 1, 6], ['Bengal Bowl', 1, 6], ['Koozie Bowl', 3, 6],
    ['Toilet Bowl', 7, 12], ['Diarrhea Bowl', 7, 12], ['Butler Bowl', 9, 12],
  ];

  for (const [bowl, first, last] of bowls) {
    fireEvent.change(bowlSelect, { target: { value: bowl } });
    const [winner] = getBowlWinner(bowl, season);
    expect(winner).toBeDefined();
    const seed = getUserSeasonPlace(winner!.user_id, season);
    expect(seed).toBeGreaterThanOrEqual(first);
    expect(seed).toBeLessThanOrEqual(last);
    const table = screen.getAllByRole('table')[0];
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map(row => within(row).getAllByRole('cell').map(cell => cell.textContent)))
      .toEqual(Array.from({ length: last - first + 1 }, (_, index) => {
        const rowSeed = first + index;
        return [String(rowSeed), rowSeed === seed ? '1' : '0'];
      }));
    fireEvent.click(screen.getByRole('button', { name: `Show winners for seed ${seed}` }));
    expect(screen.getByRole('heading', { name: `${bowl} Winners - Seed ${seed}` })).toBeInTheDocument();
    const details = screen.getAllByRole('table')[1];
    expect(within(details).getByText('2021')).toBeInTheDocument();
    expect(within(details).getByText(winner!.metadata.team_name)).toBeInTheDocument();
  }
});

test('excludes active and future bowls and completed bowls with missing scores', () => {
  const finalWeek = season.settings.playoff_week_start + 2;
  const active = {
    ...season, status: 'in_season',
    nflSeasonInfo: { ...season.nflSeasonInfo, season: season.season, week: finalWeek },
  };
  const future = { ...active, nflSeasonInfo: { ...active.nflSeasonInfo, week: finalWeek - 2 } };
  const incomplete = { ...season, matchupInfo: season.matchupInfo.filter(entry => entry.week !== finalWeek - 1) };
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  render(<WinningSeed data={[active, future, incomplete]} />);
  fireEvent.change(screen.getByLabelText('Bowl'), { target: { value: 'Koozie Bowl' } });
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell')[1].textContent))
    .toEqual(['0', '0', '0', '0']);
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('completed bowl scores are missing'));
  warning.mockRestore();
});

test('aggregates archived wins and lists every winner for a seed in year order', () => {
  render(<WinningSeed data={archivedLeagueData} />);
  const row = screen.getByRole('button', { name: 'Show winners for seed 1' }).closest('tr')!;
  expect(within(row).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['1', '4']);
  fireEvent.click(row);
  const details = screen.getAllByRole('table')[1];
  expect(within(details).getAllByRole('row').slice(1).map(item =>
    within(item).getAllByRole('cell').map(cell => cell.textContent)
  )).toEqual([
    ['2025', 'John'], ['2023', 'Alex'], ['2022', 'Connar'], ['2019', 'Connar'],
  ]);
});

test('switches between the list and winners on mobile, including seeds with no wins', () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 });
  render(<WinningSeed data={[]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show winners for seed 1' }));
  expect(screen.getByText('No winners for this seed.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Back to List' }));
  expect(screen.getByRole('button', { name: 'Show winners for seed 1' })).toBeVisible();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});
