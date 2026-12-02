import { getMatchupAchievements } from "./AchievementMatchups";
import LeagueData from "../Interfaces/LeagueData";

type Pair = [number, number, number, number];

function makeLeague(pairsByWeek: Record<number, Pair[]>, currentWeek = 20): LeagueData {
  const rosters = [1, 2, 3, 4].map((roster_id) => ({
    roster_id,
    owner_id: `user-${roster_id}`,
  }));
  const matchupInfo = Object.entries(pairsByWeek).map(([week, pairs]) => ({
    week: Number(week),
    matchups: pairs.flatMap(([firstRoster, firstScore, secondRoster, secondScore], index) => [
      { matchup_id: index + 1, roster_id: firstRoster, points: firstScore },
      { matchup_id: index + 1, roster_id: secondRoster, points: secondScore },
    ]),
  }));

  return {
    season: "2025",
    nflSeasonInfo: { season: "2025", week: currentWeek, season_type: "regular" },
    settings: { playoff_week_start: 10, start_week: 1 },
    rosters,
    users: rosters.map((roster) => ({
      user_id: roster.owner_id,
      display_name: roster.owner_id,
      metadata: { team_name: roster.owner_id },
    })),
    matchupInfo,
  } as unknown as LeagueData;
}

function achievement(league: LeagueData, id: string) {
  return getMatchupAchievements([league], "user-1").find((item) => item.id === id)!;
}

describe("getMatchupAchievements", () => {
  it("uses the highest qualifying tier and excludes the active week", () => {
    const league = makeLeague({
      1: [[1, 201, 2, 150], [3, 90, 4, 80]],
      2: [[1, 250, 2, 100], [3, 90, 4, 80]],
    }, 2);

    expect(achievement(league, "team-score").events).toEqual([
      { tier: 3, year: 2025, week: 1, detail: "Score 201 vs user-2 (150)", detailParts: ["Score 201 vs ", { userId: "user-2" }, " (150)"] },
    ]);
  });

  it("preserves Nice and removes Almost Nice and Jackpot", () => {
    const league = makeLeague({
      1: [[1, 170, 2, 100], [3, 68, 4, 60]],
      2: [[1, 68, 2, 60], [3, 90, 4, 80]],
      3: [[1, 69, 2, 60], [3, 90, 4, 80]],
      4: [[1, 68.99, 2, 60], [3, 90, 4, 80]],
    }, 5);

    expect(achievement(league, "team-score").events.map((event) => event.tier)).toEqual([0]);
    expect(getMatchupAchievements([league], "user-1").map((badge) => badge.id))
      .not.toEqual(expect.arrayContaining(["almost-nice", "jackpot"]));
    expect(achievement(league, "nice").events).toHaveLength(1);
    expect(achievement(league, "under-50").events).toHaveLength(0);
  });

  it("records the harder close-win tier and exact ties separately", () => {
    const league = makeLeague({
      1: [[1, 100.49, 2, 100], [3, 70, 4, 70]],
      2: [[1, 70, 2, 70], [3, 70, 4, 60]],
      3: [[1, 100.09, 2, 100], [3, 70, 4, 60]],
      4: [[1, 100.1, 2, 100], [3, 70, 4, 60]],
      5: [[1, 100.01, 2, 100], [3, 70, 4, 60]],
      6: [[1, 100.02, 2, 100], [3, 70, 4, 60]],
      7: [[1, 100.5, 2, 100], [3, 70, 4, 60]],
      8: [[1, 101, 2, 100], [3, 70, 4, 60]],
    }, 9);

    expect(achievement(league, "close-win").events.map(({ week, tier }) => [week, tier]))
      .toEqual([[1, 0], [3, 3], [4, 2], [5, 3], [6, 3]]);
    expect(achievement(league, "exact-tie").events).toHaveLength(1);
  });

  it("does not turn a bye or incomplete matchup into an achievement", () => {
    const league = makeLeague({ 1: [[2, 150, 3, 100], [4, 80, 3, 90]] }, 3);
    league.matchupInfo[0].matchups = league.matchupInfo[0].matchups.filter(
      (matchup) => matchup.roster_id !== 1
    );

    expect(achievement(league, "team-score").events).toHaveLength(0);
    expect(achievement(league, "exact-tie").events).toHaveLength(0);
  });

  it("preserves the original names while adding medal tiers", () => {
    const badges = getMatchupAchievements([], "user-1");
    const byId = (id: string) => badges.find((badge) => badge.id === id)!;
    expect(["team-score", "under-50", "low-score-win", "high-score-loss", "close-win", "close-loss"]
      .map((id) => byId(id).name)).toEqual([
      "Scoreboard Melter", "Dumpster Fire", "Won Ugly", "Fantasy Is Cruel", "By a Whisker", "One Yard Short",
    ]);
    for (const id of ["under-50", "close-win", "low-score-win"]) {
      expect(byId(id).tiers.map((tier) => tier.label)).toEqual(["Bronze", "Silver", "Gold", "Platinum"]);
    }
  });

  it.each([
    ["team-score", [160, 170, 180, 200], ">", (n: number): Pair => [1, n, 2, 100], [">160 points", ">170 points", ">180 points", ">200 points"]],
    ["under-50", [65, 60, 55, 50], "<", (n: number): Pair => [1, n, 2, 100], ["<65 points", "<60 points", "<55 points", "<50 points"]],
    ["low-score-win", [75, 70, 65, 60], "<", (n: number): Pair => [1, n, 2, n - 1], ["Win with <75 points", "Win with <70 points", "Win with <65 points", "Win with <60 points"]],
    ["high-score-loss", [130, 140, 145, 150], ">", (n: number): Pair => [1, n, 2, n + 1], ["Lose with >130 points", "Lose with >140 points", "Lose with >145 points", "Lose with >150 points"]],
    ["close-win", [0.5, 0.3, 0.2, 0.1], "<", (n: number): Pair => [1, 100 + n, 2, 100], ["Win by <0.5 points", "Win by <0.3 points", "Win by <0.2 points", "Win by <0.1 points"]],
    ["close-loss", [0.5, 0.3, 0.2, 0.1], "<", (n: number): Pair => [1, 100, 2, 100 + n], ["Lose by <0.5 points", "Lose by <0.3 points", "Lose by <0.2 points", "Lose by <0.1 points"]],
    ["demolition-crew", [60, 70, 80, 100], ">", (n: number): Pair => [1, 100 + n, 2, 100], ["Win by >60 points", "Win by >70 points", "Win by >80 points", "Win by >100 points"]],
    ["flattened", [60, 70, 80, 100], ">", (n: number): Pair => [1, 100, 2, 100 + n], ["Lose by >60 points", "Lose by >70 points", "Lose by >80 points", "Lose by >100 points"]],
    ["shootout", [130, 140, 150, 160], ">", (n: number): Pair => [1, n, 2, n + 1], ["Both score >130", "Both score >140", "Both score >150", "Both score >160"]],
    ["pillow-fight", [90, 80, 75, 70], "<", (n: number): Pair => [1, n, 2, n - 1], ["Both score <90", "Both score <80", "Both score <75", "Both score <70"]],
  ])("applies strict %s tier thresholds and displays their requirements", (id, thresholds, direction, pair, requirements) => {
    thresholds.forEach((threshold, index) => {
      const exact = achievement(makeLeague({ 1: [pair(threshold)] }), id);
      const crossed = achievement(makeLeague({ 1: [pair(threshold + (direction === ">" ? 0.01 : -0.01))] }), id);
      expect(exact.tiers.map((tier) => tier.requirement)).toEqual(requirements);
      expect(exact.events.map((event) => event.tier)).toEqual(index === 0 ? [] : [index - 1]);
      expect(crossed.events.map((event) => event.tier)).toEqual([index]);
    });
  });

  it("requires a bottom-half team to beat the unambiguous leader", () => {
    const giant = makeLeague({
      1: [[2, 150, 1, 70], [3, 120, 4, 100]],
      2: [[1, 160, 2, 140], [3, 110, 4, 90]],
    }, 3);
    expect(achievement(giant, "giant-killer").events.map((event) => event.week)).toEqual([2]);
    const notLeader = makeLeague({
      1: [[2, 150, 1, 70], [3, 120, 4, 100]],
      2: [[1, 160, 3, 140], [2, 110, 4, 90]],
    }, 3);
    expect(achievement(notLeader, "giant-killer").events).toHaveLength(0);
    const tiedLeaders = makeLeague({
      1: [[2, 150, 1, 70], [3, 150, 4, 100]],
      2: [[1, 160, 2, 140], [3, 110, 4, 90]],
    }, 3);
    expect(achievement(tiedLeaders, "giant-killer").events).toHaveLength(0);
  });

  it("requires first place to beat second, using standings before the week", () => {
    const leader = makeLeague({
      1: [[1, 150, 2, 70], [3, 120, 4, 100]],
      2: [[1, 130, 3, 100], [2, 110, 4, 90]],
    }, 3);
    expect(achievement(leader, "defend-the-throne").events.map((event) => event.week)).toEqual([2]);
    const third = makeLeague({
      1: [[1, 150, 2, 70], [3, 120, 4, 100]],
      2: [[1, 130, 4, 100], [2, 110, 3, 90]],
    }, 3);
    expect(achievement(third, "defend-the-throne").events).toHaveLength(0);
  });

  it("uses the entire completed season for Punching Bag, including playoff meetings and ties", () => {
    const league = makeLeague({
      1: [[1, 80, 2, 100], [3, 110, 4, 70]],
      2: [[1, 90, 2, 100], [3, 110, 4, 70]],
      3: [[1, 90, 2, 90], [3, 110, 4, 70]],
      4: [[1, 100, 3, 90], [2, 110, 4, 70]],
      5: [[1, 100, 3, 90], [2, 110, 4, 70]],
    });
    league.settings.playoff_week_start = 3;
    const bag = achievement(league, "punching-bag");
    expect(bag.unavailable).toBeUndefined();
    expect(bag.events).toEqual([expect.objectContaining({ week: 2, detail: expect.stringContaining("user-2") })]);
    league.matchupInfo[2].matchups.find((matchup) => matchup.roster_id === 1)!.points = 91;
    expect(achievement(league, "punching-bag").events).toHaveLength(0);
  });

  it("does not hide past earned season or standings badges because another season is incomplete", () => {
    const past = makeLeague({
      1: [[1, 150, 2, 80], [3, 120, 4, 70]],
      2: [[1, 130, 3, 100], [2, 110, 4, 90]],
      3: [[1, 120, 2, 100], [3, 110, 4, 90]],
      4: [[1, 120, 3, 100], [2, 110, 4, 90]],
      5: [[1, 120, 3, 100], [2, 110, 4, 90]],
      6: [[1, 120, 3, 100], [2, 110, 4, 90]],
    });
    past.settings.playoff_week_start = 4;
    const incomplete = makeLeague({ 2: [[1, 120, 2, 100], [3, 110, 4, 90]] }, 3);
    incomplete.season = "2026";
    incomplete.nflSeasonInfo.season = "2026";
    const badges = getMatchupAchievements([past, incomplete], "user-1");
    for (const id of ["season-sweep", "defend-the-throne"]) {
      const badge = badges.find((item) => item.id === id)!;
      expect(badge.events.length).toBeGreaterThan(0);
      expect(badge.unavailable).toBeUndefined();
    }
  });

  it("preserves Punching Bag earned in a completed season when the current season is unfinished", () => {
    const past = makeLeague({
      1: [[1, 80, 2, 100], [3, 110, 4, 70]],
      2: [[1, 90, 2, 100], [3, 110, 4, 70]],
      3: [[1, 100, 3, 90], [2, 110, 4, 70]],
      4: [[1, 100, 3, 90], [2, 110, 4, 70]],
      5: [[1, 100, 3, 90], [2, 110, 4, 70]],
    });
    past.settings.playoff_week_start = 3;
    const current = makeLeague({ 1: [[1, 80, 2, 100], [3, 110, 4, 70]] }, 2);
    current.season = "2026";
    current.nflSeasonInfo.season = "2026";
    const badge = getMatchupAchievements([past, current], "user-1").find((item) => item.id === "punching-bag")!;
    expect(badge.events).toHaveLength(1);
    expect(badge.unavailable).toBeUndefined();
  });

  it("does not award season badges from incomplete results", () => {
    const incomplete = makeLeague({
      1: [[1, 80, 2, 100], [3, 110, 4, 70]],
      2: [[1, 90, 2, 100], [3, 110, 4, 70]],
    }, 3);
    const badge = achievement(incomplete, "punching-bag");
    expect(badge.events).toHaveLength(0);
    expect(badge.unavailable).toMatch(/Complete season/);
  });

  it("skips league rankings when playoff bye scores are not comparable", () => {
    const league = makeLeague({ 3: [[1, 150, 2, 100]] }, 4);
    league.settings.playoff_week_start = 3;
    league.matchupInfo[0].matchups.push(
      { roster_id: 3, points: 200, matchup_id: null } as any,
      { roster_id: 4, points: 50, matchup_id: null } as any,
    );
    for (const id of ["king-of-the-hill", "bottom-of-the-barrel", "wrong-place-wrong-time", "right-place-right-time"]) {
      expect(achievement(league, id).events).toHaveLength(0);
    }
  });
});
