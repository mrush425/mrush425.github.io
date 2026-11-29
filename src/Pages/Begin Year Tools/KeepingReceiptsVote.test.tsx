import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import KeepingReceiptsVote from './KeepingReceiptsVote';
import { PhoneState } from './KeepingReceiptsTypes';

const originalFetch = global.fetch;
beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => { global.fetch = originalFetch; });

test('joins an available identity and submits a vote for the current team', async () => {
  window.history.pushState({}, '', '/vote/test-room');
  localStorage.clear();
  const state: PhoneState = {
    year: '2026',
    teams: [{ id: 'a', name: 'Team A', voterName: 'Alice' }, { id: 'b', name: 'Team B', voterName: 'Bob' }],
    claimed: ['b'], activeTeam: 'b', voting: true, voterId: null, voter: null,
  };
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input, options) => {
    const url = String(input);
    if (url.endsWith('/join')) {
      state.voterId = 'a';
      state.voter = { best: null, worst: null, answers: {} };
      return { ok: true, json: async () => ({ token: 'personal-token' }) } as Response;
    }
    if (url.endsWith('/vote')) {
      state.voter!.best = 'b';
      state.voter!.answers.b = 'best';
      return { ok: true, json: async () => ({ ok: true }) } as Response;
    }
    return { ok: true, json: async () => ({ ...state }) } as Response;
  });

  render(<KeepingReceiptsVote />);
  expect(await screen.findByRole('button', { name: 'Bob (joined)' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Alice' }));
  expect(await screen.findByText('Voting on: Team B')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Best/ }));
  expect(await screen.findByText(/Your vote: best/)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: /Best/ })).not.toBeDisabled());
  const voteCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/vote'));
  expect(voteCall?.[1]?.body).toBe(JSON.stringify({ teamId: 'b', choice: 'best' }));
  expect(localStorage.getItem('post-draft-voter-test-room')).toBe('personal-token');
  fetchMock.mockRestore();
});

test('rejects duplicate identity with the server message', async () => {
  window.history.pushState({}, '', '/vote/another-room');
  localStorage.clear();
  jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    if (String(input).endsWith('/join')) {
      return { ok: false, status: 409, json: async () => ({ error: 'That name is already claimed.' }) } as Response;
    }
    return { ok: true, json: async () => ({
      year: '2026', teams: [{ id: 'a', name: 'Team A', voterName: 'Alice' }],
      claimed: [], activeTeam: null, voting: false, voterId: null, voter: null,
    }) } as Response;
  });
  render(<KeepingReceiptsVote />);
  fireEvent.click(await screen.findByRole('button', { name: 'Alice' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('That name is already claimed.'));
  jest.restoreAllMocks();
});
