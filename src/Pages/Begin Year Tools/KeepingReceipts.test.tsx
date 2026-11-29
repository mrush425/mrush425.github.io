import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import KeepingReceipts, { createVotesCsv } from './KeepingReceipts';
import { HostState, VotingSession } from './KeepingReceiptsTypes';

test('exports one year-stamped row per voter with escaped team names', () => {
  const session: VotingSession = {
    year: '2026', leagueId: '123', activeTeam: 'a', voting: true,
    teams: [
      { id: 'a', name: 'Team, "A"', voterName: 'Alice', positions: [], starters: [], bench: [] },
      { id: 'b', name: '=Formula', voterName: 'Bob', positions: [], starters: [], bench: [] },
    ],
    voters: {
      a: { joined: true, best: 'a', worst: 'b', answers: {} },
      b: { joined: false, best: null, worst: null, answers: {} },
    },
  };
  expect(createVotesCsv(session)).toBe(
    '\uFEFF"Year","Voter","Best team","Worst team"\r\n' +
    '"2026","Alice","Team, ""A""","\'=Formula"\r\n' +
    '"2026","Bob","",""'
  );
});

test('host starts voting and displays best and worst voters under the selected team', async () => {
  const state: HostState = {
    room: 'room', addresses: ['192.168.1.12'],
    session: {
      year: '2026', leagueId: '123', activeTeam: 'a', voting: false,
      teams: [
        { id: 'a', name: 'Team A', voterName: 'Alice', positions: [], starters: [], bench: [] },
        { id: 'b', name: 'Team B', voterName: 'Bob', positions: [], starters: [], bench: [] },
        { id: 'c', name: 'Team C', voterName: 'Carol', positions: [], starters: [], bench: [] },
      ],
      voters: {
        a: { joined: true, best: 'a', worst: null, answers: { a: 'best' } },
        b: { joined: true, best: null, worst: 'a', answers: { a: 'worst' } },
        c: { joined: true, best: null, worst: null, answers: { a: 'neither' } },
      },
    },
  };
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async (_url, options) => {
    if (options?.method === 'POST') state.session!.voting = true;
    return { ok: true, json: async () => ({ ...state }) } as Response;
  });
  const { unmount } = render(<KeepingReceipts />);
  expect(await screen.findByText(/3\/3 responded/)).toBeInTheDocument();
  const team = screen.getByRole('button', { name: 'Team A' }).closest('section')!;
  expect(within(team).getByText('🏆 Alice')).toBeInTheDocument();
  expect(within(team).getByText('💩 Bob')).toBeInTheDocument();
  expect(within(team).queryByText(/Carol/)).not.toBeInTheDocument();
  expect(screen.getByText('Change league').closest('details')).not.toHaveAttribute('open');
  expect(await screen.findByTitle('Scan to join voting')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Start voting' }));
  expect(await screen.findByRole('button', { name: 'Pause voting' })).toBeInTheDocument();
  expect(screen.queryByTitle('Scan to join voting')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show QR code' }));
  expect(screen.getByTitle('Scan to join voting')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Change league'));
  expect(screen.getByText('Change league').closest('details')).toHaveAttribute('open');
  unmount();
  global.fetch = originalFetch;
});

test('explains how to start the voting server when the development server returns HTML', async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async () => ({
    ok: true, json: async () => JSON.parse('<!DOCTYPE html>'),
  } as Response));
  const { unmount } = render(<KeepingReceipts />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Run npm run vote:host and open the host URL it prints.');
  unmount();
  global.fetch = originalFetch;
});

test('requires confirmation before starting over', async () => {
  const state: HostState = {
    addresses: [],
    session: {
      year: '2026', leagueId: '123', activeTeam: 'a', voting: true,
      teams: [{ id: 'a', name: 'Team A', voterName: 'Alice', positions: [], starters: [], bench: [] }],
      voters: { a: { joined: true, best: 'a', worst: null, answers: { a: 'best' } } },
    },
  };
  const originalFetch = global.fetch;
  const fetchMock = jest.fn(async (_url: RequestInfo | URL, _options?: RequestInit) =>
    ({ ok: true, json: async () => state } as Response));
  global.fetch = fetchMock;
  const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  const { unmount } = render(<KeepingReceipts />);
  const reset = await screen.findByRole('button', { name: 'Start over' });
  fireEvent.click(reset);
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/host/reset')).toBe(false);
  fireEvent.click(reset);
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === '/api/host/reset')).toBe(true));
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('clears all votes'));
  unmount();
  confirm.mockRestore();
  global.fetch = originalFetch;
});
