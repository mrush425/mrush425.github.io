import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, within } from '@testing-library/react';
import archivedLeagueData from '../../Data/Sleeper Data';
import * as recordCalculations from '../../Helper Files/RecordCalculations';
import TrollNavBar from '../../Navigation/TrollNavBar';
import ScheduleAnalyzer from './ScheduleAnalyzer';

test('schedule analyzer is linked from the troll profile and shows historical comparisons', () => {
  const user = archivedLeagueData[0].users[0];
  render(
    <MemoryRouter>
      <TrollNavBar userId={user.user_id} userName={user.metadata.team_name} leagueData={archivedLeagueData} />
      <ScheduleAnalyzer
        userId={user.user_id}
        userName={user.metadata.team_name}
        leagueData={archivedLeagueData}
      />
    </MemoryRouter>
  );

  expect(screen.getByRole('link', { name: /Schedule Analyzer/ })).toHaveAttribute(
    'href',
    `/troll/${user.user_id}/schedule-analyzer`
  );
  expect(screen.getByRole('heading', { name: `${user.metadata.team_name} Schedule Analyzer` }))
    .toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Actual record' })).toBeInTheDocument();
  expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
});

test('shows total records against everyone next to season and career averages', () => {
  const league = archivedLeagueData[0];
  const user = league.users[0];
  const outcome = {
    schedule: user,
    record: { wins: 1, losses: 1, ties: 0 },
  };
  const analyses: Record<string, recordCalculations.ScheduleRecordAnalysis> = {
    '2020': {
      actual: outcome,
      average: { wins: 1.5, losses: 0.5, ties: 0 },
      againstEveryone: { wins: 3, losses: 1, ties: 0 },
      best: outcome,
      worst: outcome,
    },
    '2021': {
      actual: outcome,
      average: { wins: 1, losses: 0.5, ties: 0.5 },
      againstEveryone: { wins: 2, losses: 1, ties: 1 },
      best: outcome,
      worst: outcome,
    },
  };
  const analyze = jest.spyOn(recordCalculations, 'analyzeScheduleRecords')
    .mockImplementation((_, data) => analyses[data.season]);

  render(
    <ScheduleAnalyzer
      userId={user.user_id}
      userName={user.metadata.team_name}
      leagueData={[{ ...league, season: '2020' }, { ...league, season: '2021' }]}
    />
  );

  const career = within(screen.getByRole('table', { name: 'Career Summary' }));
  expect(career.getByRole('row', { name: '2-2-0 2.5-1-0.5 5-2-1 2-2-0 2-2-0' }))
    .toBeInTheDocument();
  const seasons = within(screen.getByRole('table', { name: 'By Season' }));
  expect(seasons.getByRole('row', { name: /2021 1-1-0 1-0.5-0.5 2-1-1/ })).toBeInTheDocument();
  expect(seasons.getByRole('row', { name: /2020 1-1-0 1.5-0.5-0 3-1-0/ })).toBeInTheDocument();

  analyze.mockRestore();
});
