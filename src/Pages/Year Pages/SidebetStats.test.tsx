import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import archivedLeagueData from '../../Data/Sleeper Data';
import SidebetStats from './SidebetStats';

jest.mock('../../Navigation/YearNavBar', () => () => null);

test('shows per-game averages for position stats in the yearly sidebet table', async () => {
  render(<SidebetStats data={archivedLeagueData[0]} />);

  const dropdown = screen.getByRole('combobox');
  const option = screen.getByRole('option', { name: 'The Connar Effect' }) as HTMLOptionElement;
  fireEvent.change(dropdown, { target: { value: option.value } });

  expect((await screen.findAllByText(/\(\d+\.\d{2} PPG\)/)).length).toBeGreaterThan(0);
});
