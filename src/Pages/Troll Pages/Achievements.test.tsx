import React from 'react';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Achievements from './Achievements';
import TrollData from './TrollData';
import TrollNavBar from '../../Navigation/TrollNavBar';
import LeagueAchievements from '../League Pages/LeagueAchievements';
import { getMatchupAchievements } from '../../Helper Files/AchievementMatchups';
import { getLineupAchievements } from '../../Helper Files/AchievementLineups';
import { getCareerAchievements } from '../../Helper Files/AchievementCareer';
import { getBowlAchievements } from '../../Helper Files/AchievementBowls';
import { getTouchdownAchievements } from '../../Helper Files/AchievementTouchdowns';
import { getTransactionAchievements } from '../../Helper Files/AchievementTransactions';
import LeagueData from '../../Interfaces/LeagueData';

jest.mock('../../Helper Files/AchievementMatchups', () => ({ getMatchupAchievements: jest.fn() }));
jest.mock('../../Helper Files/AchievementLineups', () => ({ getLineupAchievements: jest.fn() }));
jest.mock('../../Helper Files/AchievementCareer', () => ({ getCareerAchievements: jest.fn() }));
jest.mock('../../Helper Files/AchievementBowls', () => ({ getBowlAchievements: jest.fn() }));
jest.mock('../../Helper Files/AchievementTouchdowns', () => ({ getTouchdownAchievements: jest.fn() }));
jest.mock('../../Helper Files/AchievementTransactions', () => ({ getTransactionAchievements: jest.fn() }));
jest.mock('./TrollHome', () => () => <div>home</div>);
jest.mock('./CareerProgression', () => () => <div>career</div>);
jest.mock('./Matchups', () => () => <div>matchups</div>);
jest.mock('./BestPlayers', () => () => <div>best</div>);
jest.mock('./FavoritePlayers', () => () => <div>fav</div>);

const tiers = [
  { label: 'Bronze', requirement: 'bronze req' },
  { label: 'Silver', requirement: 'silver req' },
  { label: 'Gold', requirement: 'gold req' },
  { label: 'Platinum', requirement: 'platinum req' },
];

const bronze = {
  id: 'b', name: 'Bronze Badge', emoji: '🥉', category: 'Matchups', description: 'd1', tiers,
  events: [{ tier: 0, year: 2022, week: 3, detail: 'bronze evidence' }],
};
const gold = {
  id: 'g', name: 'Gold Badge', emoji: '🥇', category: 'Lineups', description: 'd2', tiers,
  events: [
    { tier: 0, year: 2021, week: 1, detail: 'low' },
    { tier: 2, year: 2023, week: 9, detail: 'gold evidence' },
  ],
};
const silverGold = {
  id: 'sg', name: 'Two Tier Badge', emoji: '🎖️', category: 'Career', description: 'd5',
  tiers: [{ label: 'Silver', requirement: 'sg silver' }, { label: 'Gold', requirement: 'sg gold' }],
  events: [{ tier: 1, year: 2020, detail: 'season evidence' }],
};
const locked = { id: 'l', name: 'Locked Badge', emoji: '🔒', category: 'Career', description: 'd3', tiers, events: [] };
const unavailable = {
  id: 'u', name: 'Missing Badge', emoji: '❓', category: 'Career', description: 'd4', tiers: [], events: [],
  unavailable: 'no data loaded',
};
const partial = {
  id: 'p', name: 'Partial Badge', emoji: '🧩', category: 'Career', description: 'd6', tiers, events: [],
};
const touchdown = {
  id: 't', name: 'Touchdown Badge', emoji: '🏈', category: 'Lineups', description: 'd7', tiers,
  events: [{ tier: 1, year: 2019, week: 5, detail: 'td evidence' }],
};

const mocked = (fn: unknown) => fn as jest.Mock;

beforeEach(() => {
  mocked(getMatchupAchievements).mockReturnValue([bronze]);
  mocked(getLineupAchievements).mockReturnValue([gold]);
  mocked(getCareerAchievements).mockReturnValue([locked, unavailable]);
  mocked(getBowlAchievements).mockReturnValue([]);
  mocked(getTouchdownAchievements).mockResolvedValue([]);
  mocked(getTransactionAchievements).mockReturnValue([]);
});

const renderPage = async () => {
  const utils = render(<Achievements userId="u1" userName="Bob" leagueData={[]} />);
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  return utils;
};

test('shows earned bowl achievements and their evidence', async () => {
  mocked(getBowlAchievements).mockReturnValue([{
    id: 'troll-bowl', name: 'Troll Bowl', emoji: '🏆', category: 'Playoffs',
    description: 'Win the Troll Bowl.', tiers: [{ label: 'Unlocked', requirement: 'Win the Troll Bowl' }],
    events: [{ tier: 0, year: 2024, week: 17, detail: 'Winner defeated Loser: 120 - 100' }],
  }]);
  await renderPage();
  fireEvent.click(badge('Troll Bowl'));
  expect(screen.getByText('Winner defeated Loser: 120 - 100')).toBeInTheDocument();
  expect(screen.getByText('2024 · Week 17')).toBeInTheDocument();
  expect(cardOf('Troll Bowl')).toHaveClass('ach-tier-unlocked');
  expect(within(cardOf('Troll Bowl')).getByText('Unlocked', { selector: '.ach-event-tier' })).toHaveClass('ach-tier-unlocked');
});

test('shows calculated transaction achievements', async () => {
  mocked(getTransactionAchievements).mockReturnValue([{
    ...bronze, id: 'waiver-wizard', name: 'Waiver Wizard', category: 'Transactions',
    events: [{ tier: 0, year: 2025, week: 17, detail: 'A pickup scored 30 points.' }],
  }]);
  await renderPage();
  fireEvent.click(badge('Waiver Wizard'));
  expect(screen.getByText('A pickup scored 30 points.')).toBeInTheDocument();
  expect(screen.getByText('2025 · Week 17')).toBeInTheDocument();
});
const badge = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) });
const cardOf = (name: string) => badge(name).closest('.ach-card') as HTMLElement;

test('badges are compact: no name or status text until revealed; aria-label has both', async () => {
  await renderPage();
  expect(screen.queryByText('Gold Badge')).not.toBeInTheDocument();
  expect(document.querySelector('.ach-grid')).not.toHaveTextContent(/Locked|Unavailable|Gold/);
  expect(badge('Gold Badge')).toHaveAttribute('aria-label', 'Gold Badge, earned, Gold tier');
  expect(badge('Bronze Badge')).toHaveAttribute('aria-label', 'Bronze Badge, earned, Bronze tier');
  expect(badge('Locked Badge')).toHaveAttribute('aria-label', 'Locked Badge, locked');
  expect(badge('Missing Badge')).toHaveAttribute('aria-label', 'Missing Badge, unavailable');
  expect(badge('Draft Steal')).toHaveAttribute('aria-label', 'Draft Steal, not implemented');
});

test('totals exclude unavailable badges', async () => {
  await renderPage();
  expect(screen.getByText(/2 of 3 available badges earned · 4 of 12 tiers/)).toBeInTheDocument();
});

test('shows current career progress instead of milestone history, including when locked', async () => {
  mocked(getCareerAchievements).mockReturnValue([
    { ...bronze, id: 'win-collector', name: 'Win Collector', progress: '31 regular-season wins.' },
    { ...locked, id: 'league-veteran', name: 'League Veteran', progress: '2 seasons played.' },
  ]);
  await renderPage();
  fireEvent.click(badge('Win Collector'));
  expect(screen.getByText('31 regular-season wins.')).toBeInTheDocument();
  expect(screen.queryByText('bronze evidence')).not.toBeInTheDocument();
  fireEvent.click(badge('Win Collector'));
  fireEvent.click(badge('League Veteran'));
  expect(screen.getByText('2 seasons played.')).toBeInTheDocument();
});

test('places every unimplemented badge after implemented badges, including when filtered', async () => {
  mocked(getCareerAchievements).mockReturnValue([
    { ...locked, id: 'one-and-done', name: 'One and Done', notImplemented: true },
    locked,
    unavailable,
  ]);
  mocked(getTouchdownAchievements).mockResolvedValue([touchdown]);
  await renderPage();
  const badgeNames = () => within(document.querySelector('.ach-grid') as HTMLElement)
    .getAllByRole('button').map((button) => button.getAttribute('aria-label'));
  expect(badgeNames().indexOf('One and Done, not implemented')).toBeGreaterThan(
    badgeNames().indexOf('Touchdown Badge, earned, Silver tier')
  );
  expect(badgeNames().indexOf('One and Done, not implemented')).toBeGreaterThan(
    badgeNames().indexOf('Missing Badge, unavailable')
  );
  expect(badgeNames()[badgeNames().length - 1]).toBe('One and Done, not implemented');
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Career' } });
  expect(badgeNames()).toEqual([
    'Locked Badge, locked',
    'Missing Badge, unavailable',
    'One and Done, not implemented',
  ]);
});

test('hover and focus reveal details, leaving hides them', async () => {
  await renderPage();
  const c = cardOf('Gold Badge');
  fireEvent.mouseEnter(c);
  const pop = within(c).getByRole('group', { name: 'Gold Badge details' });
  expect(within(pop).getByText('d2')).toBeInTheDocument();
  expect(within(pop).getByText('platinum req')).toBeInTheDocument();
  expect(within(pop).getByText('gold evidence')).toBeInTheDocument();
  expect(within(pop).getByText('2023 · Week 9')).toBeInTheDocument();
  expect(within(pop).getByText('2021 · Week 1')).toBeInTheDocument();
  fireEvent.mouseLeave(c);
  expect(screen.queryByRole('group', { name: 'Gold Badge details' })).not.toBeInTheDocument();
  fireEvent.focus(badge('Bronze Badge'));
  expect(screen.getByText('2022 · Week 3')).toBeInTheDocument();
  fireEvent.blur(badge('Bronze Badge'));
  expect(screen.queryByText('bronze evidence')).not.toBeInTheDocument();
});

test('limits a details popover to the available space above the badge', async () => {
  await renderPage();
  const c = cardOf('Gold Badge');
  const top = window.innerHeight * 0.6;
  jest.spyOn(c, 'getBoundingClientRect').mockReturnValue({
    top, bottom: top + 64, left: 100, right: 164, width: 64, height: 64,
    x: 100, y: top, toJSON: () => ({}),
  });
  fireEvent.mouseEnter(c);
  const popover = within(c).getByRole('group', { name: 'Gold Badge details' });
  expect(popover.style.getPropertyValue('--pop-max-height')).toBe(`${top - 6}px`);
});

test('click toggles pinned details and Escape closes', async () => {
  await renderPage();
  const b = badge('Gold Badge');
  fireEvent.click(b);
  expect(b).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('gold evidence')).toBeInTheDocument();
  fireEvent.mouseLeave(cardOf('Gold Badge'));
  expect(screen.getByText('gold evidence')).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByText('gold evidence')).not.toBeInTheDocument();
  fireEvent.click(b);
  fireEvent.click(b);
  expect(b).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('gold evidence')).not.toBeInTheDocument();
});

test('filters distinguish locked, not implemented, and unavailable', async () => {
  await renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Locked' }));
  expect(badge('Locked Badge')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Missing Badge,/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Draft Steal,/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Unavailable' }));
  expect(badge('Missing Badge')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Draft Steal,/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Locked Badge,/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Not implemented' }));
  expect(badge('Draft Steal')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Missing Badge,/ })).not.toBeInTheDocument();
  fireEvent.mouseEnter(cardOf('Draft Steal'));
  expect(screen.getByText('Not implemented yet.')).toBeInTheDocument();
});

test('unavailable reasons appear without incomplete-history indicators', async () => {
  mocked(getCareerAchievements).mockReturnValue([partial, unavailable]);
  await renderPage();
  expect(badge('Partial Badge')).toHaveAttribute('aria-label', 'Partial Badge, locked');
  fireEvent.mouseEnter(cardOf('Partial Badge'));
  expect(screen.queryByText(/incomplete history|additional data|why are these weeks missing/i)).not.toBeInTheDocument();
  fireEvent.mouseLeave(cardOf('Partial Badge'));
  fireEvent.mouseEnter(cardOf('Missing Badge'));
  expect(screen.getByText('no data loaded')).toBeInTheDocument();
});

test('links every structured opponent reference without confusing scores for IDs', async () => {
  const alex = '473933216856666112';
  mocked(getMatchupAchievements).mockReturnValue([]);
  mocked(getCareerAchievements).mockReturnValue([{
    ...bronze,
    events: [{
      tier: 0, year: 2024, week: 1, detail: `42 vs ${alex}, 42, ${alex}, missing`,
      detailParts: ['42 vs ', { userId: alex }, ', ', { userId: '42' }, ', ', { userId: alex }, ', ', { userId: 'missing' }],
    }],
  }]);
  const league = {
    season: '2024',
    users: [
      { user_id: alex, display_name: 'Old name', metadata: { team_name: 'Old nickname' } },
      { user_id: '42', display_name: 'New name', metadata: {} },
    ],
  } as LeagueData;
  render(<MemoryRouter><Achievements userId="u1" userName="Bob" leagueData={[league]} /></MemoryRouter>);
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  fireEvent.focus(badge('Bronze Badge'));
  const pop = screen.getByRole('group', { name: 'Bronze Badge details' });
  expect(within(pop).getAllByRole('link', { name: 'Alex' })).toHaveLength(2);
  expect(within(pop).getAllByRole('link', { name: 'Alex' })[0]).toHaveAttribute('href', `/troll/${alex}`);
  const fallback = within(pop).getByRole('link', { name: 'New name' });
  expect(fallback).toHaveAttribute('href', '/troll/42');
  expect(within(pop).getByRole('link', { name: 'Unknown troll' })).toHaveAttribute('href', '/troll/missing');
  expect(pop).toHaveTextContent('42 vs Alex, New name, Alex, Unknown troll');
  fireEvent.blur(badge('Bronze Badge'), { relatedTarget: fallback });
  expect(screen.getByRole('group', { name: 'Bronze Badge details' })).toBeInTheDocument();
});

test('colors tiers by label, not index', async () => {
  mocked(getCareerAchievements).mockReturnValue([silverGold]);
  await renderPage();
  const c = cardOf('Two Tier Badge');
  expect(c).toHaveClass('ach-tier-gold');
  fireEvent.mouseEnter(c);
  expect(screen.getByText('2020')).toBeInTheDocument();
  const items = within(c).getAllByRole('listitem').filter((li) => li.className.includes('ach-tier-item'));
  expect(items[0]).toHaveClass('ach-tier-silver');
  expect(items[1]).toHaveClass('ach-tier-gold');
});

test('image failure falls back to emoji', async () => {
  mocked(getCareerAchievements).mockReturnValue([{ ...locked, image: 'broken.png' }]);
  const { container } = await renderPage();
  const img = container.querySelector('img.ach-icon-img') as HTMLImageElement;
  fireEvent.error(img);
  expect(container.querySelector('img.ach-icon-img')).toBeNull();
  expect(screen.getByText('🔒')).toBeInTheDocument();
});

test('surfaces calculation errors with details', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  mocked(getLineupAchievements).mockImplementation(() => { throw new Error('boom'); });
  mocked(getCareerAchievements).mockReturnValue({} as any);
  await renderPage();
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Lineup achievements: boom');
  expect(alert).toHaveTextContent('Career achievements: expected an array');
  expect(spy).toHaveBeenCalled();
  spy.mockRestore();
});

test('touchdown badges load asynchronously while other cards stay visible', async () => {
  let resolve: (v: any) => void = () => {};
  mocked(getTouchdownAchievements).mockReturnValue(new Promise((r) => { resolve = r; }));
  render(<Achievements userId="u1" userName="Bob" leagueData={[]} />);
  expect(screen.getByRole('status')).toHaveTextContent(/Loading touchdown/);
  expect(badge('Gold Badge')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Touchdown Badge,/ })).not.toBeInTheDocument();
  await act(async () => { resolve([touchdown]); });
  expect(badge('Touchdown Badge')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fireEvent.mouseEnter(cardOf('Touchdown Badge'));
  expect(screen.getByText('2019 · Week 5')).toBeInTheDocument();
});

test('touchdown failure is reported explicitly', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  mocked(getTouchdownAchievements).mockRejectedValue(new Error('td broke'));
  await renderPage();
  expect(screen.getByRole('alert')).toHaveTextContent('Touchdown achievements: td broke');
  expect(badge('Gold Badge')).toBeInTheDocument();
  spy.mockRestore();
});

test('stale touchdown results are ignored after user change', async () => {
  const resolvers: Array<(v: any) => void> = [];
  mocked(getTouchdownAchievements).mockImplementation(() => new Promise((r) => { resolvers.push(r); }));
  const { rerender } = render(<Achievements userId="u1" userName="Bob" leagueData={[]} />);
  rerender(<Achievements userId="u2" userName="Sue" leagueData={[]} />);
  await act(async () => { resolvers[1]([]); });
  await act(async () => { resolvers[0]([touchdown]); });
  expect(screen.queryByRole('button', { name: /^Touchdown Badge,/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('nav links to achievements', () => {
  render(
    <MemoryRouter>
      <TrollNavBar userId="u1" userName="Bob" leagueData={[]} />
    </MemoryRouter>
  );
  expect(screen.getByRole('link', { name: /Achievements/ })).toHaveAttribute('href', '/troll/u1/achievements');
});

test('route /troll/:id/achievements renders the page', async () => {
  render(
    <MemoryRouter initialEntries={['/troll/u1/achievements']}>
      <Routes>
        <Route path="/troll/:trollId/*" element={<TrollData data={[]} />} />
      </Routes>
    </MemoryRouter>
  );
  expect(screen.getByText('u1 Achievements')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
});

test('league achievements combine historical owners without combining individual career progress', async () => {
  const data = [
    { season: '2024', rosters: [{ owner_id: 'u1' }, { owner_id: 'u2' }], users: [
      { user_id: 'u1', display_name: 'First', metadata: {} },
      { user_id: 'u2', display_name: 'Second', metadata: {} },
    ] },
    { season: '2023', rosters: [{ owner_id: 'u1' }, { owner_id: 'u3' }], users: [
      { user_id: 'u3', display_name: 'Former', metadata: {} },
    ] },
  ] as LeagueData[];
  mocked(getMatchupAchievements).mockImplementation((_: LeagueData[], id: string) => [{
    ...bronze,
    events: id === 'u1' ? bronze.events : id === 'u3' ? [{ tier: 2, year: 2023, detail: 'former evidence' }] : [],
  }]);
  mocked(getLineupAchievements).mockReturnValue([]);
  mocked(getCareerAchievements).mockImplementation((_: LeagueData[], id: string) => [{
    ...locked, progress: '20 wins.', events: [],
    ...(id === 'u2' ? { unavailable: 'missing history' } : {}),
  }]);
  mocked(getTouchdownAchievements).mockImplementation(async (_: LeagueData[], id: string) =>
    [{ ...touchdown, events: id === 'u2' ? touchdown.events : [] }]);

  render(<MemoryRouter><LeagueAchievements data={data} /></MemoryRouter>);
  await waitFor(() => expect(screen.queryByText(/Loading touchdown/)).not.toBeInTheDocument());

  expect(screen.getByRole('heading', { name: 'League Achievements' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Achievements/ })).toHaveAttribute('href', '/league-stats/achievements');
  expect(screen.getByText(/2 of 2 available badges earned · 5 of 8 tiers/)).toBeInTheDocument();
  expect(badge('Bronze Badge')).toHaveAttribute('aria-label', 'Bronze Badge, earned, Gold tier');
  expect(badge('Locked Badge')).toHaveAttribute('aria-label', 'Locked Badge, unavailable');
  expect(screen.getByText(/league progress may be incomplete/)).toBeInTheDocument();
  expect(getMatchupAchievements).toHaveBeenCalledTimes(3);

  fireEvent.click(badge('Bronze Badge'));
  expect(screen.getByRole('link', { name: 'Former' })).toHaveAttribute('href', '/troll/u3');
  expect(screen.getByText(/former evidence/)).toBeInTheDocument();
  fireEvent.click(badge('Touchdown Badge'));
  expect(screen.getByRole('link', { name: 'Second' })).toHaveAttribute('href', '/troll/u2');
});

test('league badge remains earned when another troll cannot be evaluated', async () => {
  const data = [{
    season: '2024', rosters: [{ owner_id: 'u1' }, { owner_id: 'u2' }],
    users: [{ user_id: 'u1', display_name: 'First', metadata: {} }],
  }] as LeagueData[];
  mocked(getMatchupAchievements).mockImplementation((_: LeagueData[], id: string) =>
    [id === 'u1' ? bronze : { ...bronze, events: [], unavailable: 'missing history' }]);
  mocked(getLineupAchievements).mockReturnValue([]);
  mocked(getCareerAchievements).mockReturnValue([]);
  render(<MemoryRouter><LeagueAchievements data={data} /></MemoryRouter>);
  await waitFor(() => expect(screen.queryByText(/Loading touchdown/)).not.toBeInTheDocument());
  expect(badge('Bronze Badge')).toHaveAttribute('aria-label', 'Bronze Badge, earned, Bronze tier');
  expect(screen.getByText(/league progress may be incomplete/)).toBeInTheDocument();
});

