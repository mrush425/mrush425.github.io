import LeagueData from "../Interfaces/LeagueData";
import { SleeperTransaction, TransactionInfo } from "../Interfaces/SleeperTransaction";
import archivedLeagueData from "../Data/Sleeper Data";
import { getTransactionAchievements } from "./AchievementTransactions";

function transaction(type: string, player: string, options: { bid?: number; status?: string; drop?: boolean } = {}): SleeperTransaction {
  return {
    transaction_id: player, type, status: options.status || "complete", created: 1, status_updated: 1, leg: 1,
    adds: options.drop ? null : { [player]: 1 },
    drops: options.drop ? { [player]: 1 } : null,
    settings: options.bid !== undefined ? { waiver_bid: options.bid } : null,
  };
}

function season(transactions: SleeperTransaction[][], scores: Array<[number, number, number]>, activeWeek?: number): LeagueData {
  return {
    season: "2025",
    settings: { playoff_week_start: scores.length - 2 },
    nflSeasonInfo: { season: activeWeek ? "2025" : "2026", week: activeWeek || 1 },
    rosters: [{ owner_id: "me", roster_id: 1 }],
    transactionInfo: transactions.map((items, index) => ({ week: index + 1, transactions: items })),
    matchupInfo: scores.map(([own, opponent, player], index) => ({
      week: index + 1,
      matchups: [
        { roster_id: 1, matchup_id: 1, points: own, starters: ["p"], players_points: { p: player }, starters_points: [player] },
        { roster_id: 2, matchup_id: 1, points: opponent },
      ],
    })),
  } as unknown as LeagueData;
}

const badge = (league: LeagueData, id: string) => getTransactionAchievements([league], "me").find((item) => item.id === id)!;

test("awards waiver wizard in the pickup week and bargain bin in later weeks", () => {
  const league = season([
    [transaction("waiver", "p", { bid: 5 })], [], [], [],
  ], [[100, 95, 40], [120, 110, 30], [120, 90, 30], [140, 130, 40]]);
  expect(badge(league, "waiver-wizard").events.map(({ week, tier }) => [week, tier])).toEqual([[1, 3]]);
  expect(badge(league, "bargain-bin").events.map(({ week, tier }) => [week, tier])).toEqual([[2, 3], [3, 3], [4, 3]]);
  expect(badge(league, "bargain-bin").events[0].detail).toContain("$5");
});

test("ignores failed claims and same-week changes and resets after a drop or trade", () => {
  const league = season([
    [transaction("waiver", "p", { status: "failed", bid: 0 })],
    [transaction("free_agent", "p")],
    [transaction("free_agent", "p", { drop: true })],
    [transaction("trade", "p")],
    [],
  ], [[120, 110, 30], [120, 110, 30], [120, 110, 30], [120, 110, 30], [80, 100, 0]]);
  expect(badge(league, "waiver-wizard").events).toEqual([]);
  expect(badge(league, "bargain-bin").events).toEqual([]);
  expect(getTransactionAchievements([league], "me").map((item) => item.id)).not.toContain("buyers-remorse");
});

test("applies bid boundaries and excludes the active week", () => {
  const expensive = season([[transaction("waiver", "p", { bid: 6 })], [], [], []],
    [[80, 100, 0], [80, 100, 4.99], [80, 100, 1.99], [80, 100, 0]], 4);
  expect(badge(expensive, "bargain-bin").events).toEqual([]);
  expect(badge(expensive, "waiver-wizard").events).toEqual([]);
});

test("awards a free-agent bargain without a matchup opponent", () => {
  const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
  const league = season([[transaction("free_agent", "p")], [], []],
    [[80, 100, 0], [120, 100, 25], [100, 100, 0]]);
  league.matchupInfo[1].matchups = league.matchupInfo[1].matchups.slice(0, 1);
  expect(badge(league, "bargain-bin").events).toEqual([
    expect.objectContaining({ week: 2, tier: 2, detail: expect.stringContaining("$0") }),
  ]);
  expect(warning).not.toHaveBeenCalled();
  warning.mockRestore();
});

test("reports missing transaction history and unknown bids rather than assuming zero", () => {
  const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
  const league = season([[transaction("waiver", "p")], [], [], []],
    [[100, 90, 30], [100, 90, 30], [100, 90, 30], [100, 90, 30]]);
  league.transactionInfo = league.transactionInfo!.filter((item) => item.week !== 3);
  expect(badge(league, "bargain-bin").events).toEqual([]);
  expect(warning).toHaveBeenCalledWith(expect.stringContaining("missing waiver bid"));
  expect(warning).toHaveBeenCalledWith(expect.stringContaining("missing week 3 transactions"));
  expect(badge(league, "waiver-wizard").events.map((event) => event.week)).toEqual([1]);
  league.transactionInfo = undefined;
  expect(badge(league, "waiver-wizard").unavailable).toBeDefined();
  warning.mockRestore();
});

test("does not mistake the 2020 draft roster migration for free-agent pickups", () => {
  const imported = { ...transaction("free_agent", "p"), status_updated: Date.parse("2020-09-06T20:05:00Z") };
  const league = season([[imported], [], [], []], [[120, 110, 30], [120, 110, 30], [120, 110, 30], [120, 110, 30]]);
  league.league_id = "608138707970629632";
  expect(badge(league, "bargain-bin").events).toEqual([]);
  league.transactionInfo![1].transactions.push(transaction("free_agent", "p", { drop: true }));
  league.transactionInfo![2].transactions.push({
    ...transaction("free_agent", "p"), status_updated: Date.parse("2020-09-08T20:05:00Z"),
  });
  expect(badge(league, "bargain-bin").events.map((event) => event.week)).toEqual([4]);
});

test("archived seasons contain all weekly transaction responses through the final", () => {
  archivedLeagueData.forEach((league) => {
    expect(league.transactionInfo?.map((entry: TransactionInfo) => entry.week))
      .toEqual(Array.from({ length: league.settings.playoff_week_start + 2 }, (_, index) => index + 1));
    expect(league.transactionInfo!.every((entry) => Array.isArray(entry.transactions))).toBe(true);
  });
  const achievements = getTransactionAchievements(archivedLeagueData, "473933216856666112");
  expect(achievements.every((achievement) => !achievement.unavailable)).toBe(true);
  expect(achievements.some((achievement) => achievement.events.length > 0)).toBe(true);
});

test("counts distinct completed trades involving the manager once across seasons", () => {
  const trade = (id: string, rosterIds = [1, 2], status = "complete"): SleeperTransaction => ({
    ...transaction("trade", id, { status }), roster_ids: rosterIds,
  });
  const first = season([
    [trade("1"), trade("2"), trade("3"), trade("3"), trade("failed", [1, 2], "failed")],
    [trade("4"), trade("other", [2, 3]), trade("invalid", [1])],
    [], [],
  ], [[100, 90, 0], [100, 90, 0], [100, 90, 0], [100, 90, 0]]);
  const second = season([
    Array.from({ length: 16 }, (_, index) => trade(String(index + 5))), [], [], [],
  ], [[100, 90, 0], [100, 90, 0], [100, 90, 0], [100, 90, 0]]);
  second.season = "2026";
  second.nflSeasonInfo.season = "2027";
  const events = getTransactionAchievements([second, first], "me").find(item => item.id === "trade-partner")!.events;
  expect(events.map(({ year, week, tier }) => [year, week, tier])).toEqual([
    [2026, 1, 0], [2026, 1, 1], [2026, 1, 2], [2026, 1, 3],
  ]);
});

test.each([15, 20, 25, 30])("pickup thresholds include %i points but not values below it", (threshold) => {
  const expectedTier = [15, 20, 25, 30].indexOf(threshold);
  const league = season([[transaction("waiver", "p", { bid: 5 })], [], [], []],
    [[80, 100, threshold], [80, 100, threshold], [80, 100, threshold - 0.01], [80, 100, 0]]);
  expect(badge(league, "waiver-wizard").events.map(({ week, tier }) => [week, tier])).toEqual([[1, expectedTier]]);
  expect(badge(league, "bargain-bin").events.map(({ week, tier }) => [week, tier])).toEqual(
    expectedTier === 0 ? [[2, 0]] : [[2, expectedTier], [3, expectedTier - 1]]
  );
});

test("waiver wizard needs a completed same-week waiver and starter, not a win or earlier pickup", () => {
  const league = season([
    [transaction("waiver", "p", { status: "failed" })],
    [transaction("waiver", "p", { bid: 10 })],
    [],
    [transaction("free_agent", "p")],
    [transaction("waiver", "p"), transaction("waiver", "p", { drop: true })],
    [transaction("waiver", "p")],
  ], Array.from({ length: 6 }, () => [80, 100, 25]));
  league.matchupInfo[5].matchups[0].starters = [];
  expect(badge(league, "waiver-wizard").events.map(({ week, tier }) => [week, tier])).toEqual([[2, 2]]);
});

test("counts same-week waivers after a prior missing history week but skips the active week", () => {
  const league = season([[], [transaction("waiver", "p")], [transaction("waiver", "p")]],
    [[100, 90, 30], [100, 90, 30], [100, 90, 30]], 3);
  league.transactionInfo = league.transactionInfo!.slice(1);
  const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
  expect(badge(league, "waiver-wizard").events.map(({ week }) => week)).toEqual([2]);
  warning.mockRestore();
});

test("does not count trades from the active week", () => {
  const trade = (id: string): SleeperTransaction => ({ ...transaction("trade", id), roster_ids: [1, 2] });
  const league = season([
    Array.from({ length: 4 }, (_, index) => trade(String(index))),
    [trade("active")],
  ], [[100, 90, 0], [100, 90, 0]], 2);
  expect(badge(league, "trade-partner").events).toEqual([]);
});
