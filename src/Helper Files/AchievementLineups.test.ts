import { getLineupAchievements } from "./AchievementLineups";
import LeagueData from "../Interfaces/LeagueData";

const USER_ID = "user";
const BASE_SLOTS = ["QB", "RB", "WR", "BN", "BN"];

function makeMatchup(
  rosterId: number,
  matchupId: number,
  starters: string[],
  players: string[],
  scores: Record<string, number>,
  points: number,
  starterScores?: Array<number | undefined>
): any {
  return {
    roster_id: rosterId,
    matchup_id: matchupId,
    starters,
    players,
    players_points: scores,
    starters_points: starterScores || starters.map((id) =>
      Object.prototype.hasOwnProperty.call(scores, id) ? scores[id] : undefined
    ),
    custom_points: null,
    points,
  };
}

function makeLeague(options: {
  season?: string;
  status?: string;
  currentWeek?: number;
  slots?: string[];
  weeks: Array<{ week: number; matchup: any; opponent?: any }>;
}): LeagueData {
  return {
    season: options.season || "2024",
    status: options.status || "complete",
    nflSeasonInfo: {
      season: options.season || "2024",
      week: options.currentWeek || 18,
    },
    settings: { playoff_week_start: 14 },
    roster_positions: options.slots || BASE_SLOTS,
    rosters: [{ roster_id: 1, owner_id: USER_ID, reserve: null, taxi: null }],
    matchupInfo: options.weeks.map(({ week, matchup, opponent }) => ({
      week,
      matchups: opponent ? [matchup, opponent] : [matchup],
    })),
  } as unknown as LeagueData;
}

function findAchievement(data: LeagueData[], id: string) {
  const achievement = getLineupAchievements(data, USER_ID).find((item) => item.id === id);
  if (!achievement) throw new Error(`Missing achievement: ${id}`);
  return achievement;
}

describe("getLineupAchievements", () => {
  it("uses the highest qualifying zero-based tier per completed event", () => {
    const first = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 50, "6801": 30 }, 100
    );
    const second = makeMatchup(
      1, 2, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 51, "6801": 29 }, 100
    );
    const data = [makeLeague({ weeks: [
      { week: 1, matchup: first },
      { week: 2, matchup: second },
    ] })];

    const achievement = findAchievement(data, "starter-rb-explosion");
    expect(achievement.tiers.map((tier) => tier.label)).toEqual(["Bronze", "Silver", "Gold", "Platinum"]);
    expect(achievement.tiers.map((tier) => tier.requirement)).toEqual([
      "Over 35 points",
      "Over 40 points",
      "Over 45 points",
      "Over 50 points",
    ]);
    expect(findAchievement(data, "goose-egg").tiers.map((tier) => tier.label)).toEqual(["Unlocked"]);
    expect(findAchievement(data, "bench-mob").tiers.map((tier) => tier.label)).toEqual([
      "Bronze",
      "Silver",
      "Gold",
      "Platinum",
    ]);
    expect(achievement.events.map((event) => [event.week, event.tier])).toEqual([
      [1, 2],
      [2, 3],
    ]);
    expect(achievement.events[1].detail).toContain("Christian McCaffrey");
    expect(achievement.events[1].detail).toContain("51");
  });

  it.each([
    ["QB", "1", [35, 40, 45, 50]],
    ["RB", "16", [35, 40, 45, 50]],
    ["WR", "4", [35, 40, 45, 50]],
    ["TE", "5", [25, 30, 35, 40]],
    ["K", "11", [15, 20, 25, 30]],
    ["DEF", "HOU", [20, 25, 30, 35]],
  ])("applies strict %s explosion thresholds", (position, player, thresholds) => {
    thresholds.forEach((threshold, index) => {
      const getAt = (score: number) => {
        const matchup = makeMatchup(1, 1, [player], [player], { [player]: score }, score);
        return findAchievement([makeLeague({ slots: [position], weeks: [{ week: 1, matchup }] })], `starter-${position.toLowerCase()}-explosion`);
      };
      const exact = getAt(threshold);
      expect(exact.tiers.map((tier) => tier.requirement)).toEqual(thresholds.map((n) => `Over ${n} points`));
      expect(exact.events.map((event) => event.tier)).toEqual(index === 0 ? [] : [index - 1]);
      expect(getAt(threshold + 0.01).events.map((event) => event.tier)).toEqual([index]);
    });
  });

  it.each([
    ["QB", "1"], ["RB", "16"], ["WR", "4"],
    ["TE", "5"], ["K", "11"], ["DEF", "HOU"],
  ])("unlocks Negative %s for any negative starter score", (position, player) => {
    const weeks = [0, -0.01, -6].map((score, index) => ({
      week: index + 1,
      matchup: makeMatchup(1, index + 1, [player], [player], { [player]: score }, score),
    }));
    const badge = findAchievement([makeLeague({ slots: [position], weeks })], `negative-${position.toLowerCase()}`);
    expect(badge.tiers).toEqual([{ label: "Unlocked", requirement: "Below 0 points" }]);
    expect(badge.events.map((event) => [event.week, event.tier])).toEqual([[2, 0], [3, 0]]);
    expect(badge.events[1].detail).toContain("-6");
  });

  it("applies inclusive Carry Job thresholds to a starter's share of team points", () => {
    const getAt = (score: number) => {
      const matchup = makeMatchup(1, 1, ["4046"], ["4046"], { "4046": score }, 100);
      return findAchievement([makeLeague({ slots: ["QB"], weeks: [{ week: 1, matchup }] })], "carry-job");
    };
    const thresholds = [20, 30, 40, 50];
    expect(getAt(20).tiers.map((tier) => tier.requirement))
      .toEqual(thresholds.map((n) => `At least ${n}% of team points`));
    thresholds.forEach((threshold, index) => {
      expect(getAt(threshold - 0.01).events.map((event) => event.tier)).toEqual(index === 0 ? [] : [index - 1]);
      expect(getAt(threshold).events.map((event) => event.tier)).toEqual([index]);
    });
  });

  it.each([
    ["dynamic-duo", ["4046", "4034"], ["QB", "RB"], [25, 30, 35, 40]],
    ["three-headed-monster", ["4046", "4034", "6801"], ["QB", "RB", "WR"], [20, 25, 30, 35]],
    ["rookie-sensation", ["11566"], ["QB"], [25, 30, 35, 40]],
  ])("applies strict %s thresholds", (id, players, slots, thresholds) => {
    thresholds.forEach((threshold, index) => {
      const getAt = (score: number) => {
        const scores = Object.fromEntries(players.map((player) => [player, score]));
        const matchup = makeMatchup(1, 1, players, players, scores, score * players.length);
        return findAchievement([makeLeague({ slots, weeks: [{ week: 1, matchup }] })], id);
      };
      const exact = getAt(threshold);
      expect(exact.tiers.map((tier) => tier.requirement)).toEqual(thresholds.map((n) =>
        id === "rookie-sensation" ? `Rookie starter over ${n} points` : `${players.length} starters over ${n} points`
      ));
      expect(exact.events.map((event) => event.tier)).toEqual(index === 0 ? [] : [index - 1]);
      expect(getAt(threshold + 0.01).events.map((event) => event.tier)).toEqual([index]);
    });
  });

  it("treats unknown rookie metadata above the new bronze threshold as unavailable", () => {
    const matchup = makeMatchup(1, 1, ["unknown-player-id"], ["unknown-player-id"], { "unknown-player-id": 26 }, 26);
    const badge = findAchievement([makeLeague({ slots: ["QB"], weeks: [{ week: 1, matchup }] })], "rookie-sensation");
    expect(badge.events).toEqual([]);
    expect(badge.unavailable).toContain("rookie-year metadata is missing");
  });

  it("requires the kicker or defense to lead all starters, and allows ties", () => {
    const players = ["4046", "6801", "11", "HOU"];
    const slots = ["QB", "WR", "K", "DEF"];
    const make = (scores: Record<string, number>, week: number) => ({
      week, matchup: makeMatchup(1, week, players, players, scores, Object.values(scores).reduce((a, b) => a + b, 0)),
    });
    const data = [makeLeague({ slots, weeks: [
      make({ "4046": 10, "6801": 30, "11": 20, HOU: 15 }, 1),
      make({ "4046": 10, "6801": 30, "11": 30, HOU: 15 }, 2),
      make({ "4046": 10, "6801": 30, "11": 20, HOU: 31 }, 3),
    ] })];
    expect(findAchievement(data, "kicker-carried").events.map((event) => event.week)).toEqual([2]);
    expect(findAchievement(data, "defense-wins-championships").events.map((event) => event.week)).toEqual([3]);
    const incomplete = make({ "4046": 10, "11": 30, HOU: 15 }, 1);
    const badge = findAchievement([makeLeague({ slots, weeks: [incomplete] })], "kicker-carried");
    expect(badge.events).toEqual([]);
    expect(badge.unavailable).toContain("starter scores are missing");
  });

  it.each([
    ["running-wild", [20, 25, 30, 35], ["4034", "6813"], ["RB", "RB"]],
    ["receiving-corps", [20, 25, 30, 35], ["6801", "6794"], ["WR", "WR"]],
  ])("applies strict %s thresholds to both starters", (id, thresholds, players, slots) => {
    thresholds.forEach((threshold, index) => {
      const getAt = (score: number) => {
        const matchup = makeMatchup(1, 1, players, players, Object.fromEntries(players.map((p) => [p, score])), score * 2);
        return findAchievement([makeLeague({ slots, weeks: [{ week: 1, matchup }] })], id);
      };
      expect(getAt(threshold).events.map((event) => event.tier)).toEqual(index === 0 ? [] : [index - 1]);
      expect(getAt(threshold + 0.01).events.map((event) => event.tier)).toEqual([index]);
      expect(getAt(threshold).tiers.map((tier) => tier.requirement))
        .toEqual(thresholds.map((n) => `2 ${slots[0]}s over ${n} points`));
    });
  });

  it.each([
    ["benchwarmer-all-star", [25, 30, 35, 40]],
    ["wrong-button", [15, 20, 25, 30]],
    ["bench-mob", [70, 80, 90, 100]],
    ["full-house", [200, 220, 240, 250]],
    ["wrong-team", [0, 5, 10, 20]],
  ])("applies strict %s thresholds", (id, thresholds) => {
    thresholds.forEach((threshold, index) => {
      const getAt = (value: number) => {
        const starter = id === "full-house" || id === "wrong-team" ? 100 : 0;
        const bench = id === "full-house" ? value - starter : id === "wrong-team" ? value + starter : value;
        const matchup = makeMatchup(1, 1, ["4046"], ["4046", "5849"], { "4046": starter, "5849": bench }, starter);
        return findAchievement([makeLeague({ slots: ["QB", "BN"], weeks: [{ week: 1, matchup }] })], id);
      };
      expect(getAt(threshold).events.map((event) => event.tier)).toEqual(index === 0 ? [] : [index - 1]);
      expect(getAt(threshold + 0.01).events.map((event) => event.tier)).toEqual([index]);
    });
  });

  it("does not turn a missing score into a zero badge or include the live week", () => {
    const priorWeek = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 51 }, 71, [20, 51]
    );
    const liveWeek = makeMatchup(
      1, 2, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 80, "6801": 0 }, 100
    );
    const data = [makeLeague({
      season: "2025",
      status: "in_season",
      currentWeek: 2,
      weeks: [
        { week: 1, matchup: priorWeek },
        { week: 2, matchup: liveWeek },
      ],
    })];

    const rb = findAchievement(data, "starter-rb-explosion");
    expect(rb.events).toHaveLength(0);
    expect(rb.unavailable).toContain("missing");
    expect(findAchievement(data, "goose-egg").events).toHaveLength(0);
  });

  it("retains reliable events when another week lacks scores", () => {
    const incomplete = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 51 }, 71, [20, 51]
    );
    const complete = makeMatchup(
      1, 2, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 52, "6801": 10 }, 82
    );
    const data = [makeLeague({ weeks: [
      { week: 1, matchup: incomplete },
      { week: 2, matchup: complete },
    ] })];

    const achievement = findAchievement(data, "starter-rb-explosion");
    expect(achievement.events.map((event) => event.week)).toEqual([2]);
    expect(achievement.unavailable).toBeUndefined();
  });

  it("calculates score-only badges without inventing a missing starter position", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "unknown-player-id", "6801"],
      ["4046", "unknown-player-id", "6801"],
      { "4046": 35, "unknown-player-id": 35, "6801": 5 }, 75
    );
    const data = [makeLeague({ weeks: [{ week: 1, matchup }] })];

    expect(findAchievement(data, "dynamic-duo").events[0].tier).toBe(1);
    expect(findAchievement(data, "starter-rb-explosion").unavailable).toContain("positions are missing");
  });

  it("validates flex replacements and compares against an optimal lineup", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801", "6813", "6794"],
      { "4046": 20, "4034": 10, "6801": 10, "6813": 42, "6794": 30 }, 40
    );
    const opponent = {
      ...makeMatchup(2, 1, ["5849", "5892", "7564"], ["5849", "5892", "7564"], {
        "5849": 69, "5892": 0, "7564": 0,
      }, 69),
    };
    const data = [makeLeague({
      slots: ["QB", "RB", "FLEX", "BN", "BN"],
      weeks: [{ week: 1, matchup, opponent }],
    })];

    expect(findAchievement(data, "shouldve-started-him").events).toHaveLength(1);
    expect(findAchievement(data, "wrong-button").events[0].tier).toBe(3);
    expect(findAchievement(data, "lineup-genius").events).toHaveLength(0);
    expect(findAchievement(data, "wrong-team").events).toHaveLength(1);
  });

  it("reports an optimal lineup as lineup genius", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 30, "6801": 25 }, 75
    );
    const data = [makeLeague({ weeks: [{ week: 1, matchup }] })];

    expect(findAchievement(data, "lineup-genius").events).toHaveLength(1);
  });

  it("does not compare an incomplete lineup against a partial optimal lineup", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "0"], ["4046", "4034"],
      { "4046": 20, "4034": 30 }, 50, [20, 30, 0]
    );
    const data = [makeLeague({
      slots: ["QB", "RB", "TE", "BN"],
      weeks: [{ week: 1, matchup }],
    })];

    expect(findAchievement(data, "lineup-genius").events).toHaveLength(0);
    expect(findAchievement(data, "lineup-genius").unavailable).toContain("complete, position-eligible roster");
  });

  it("keeps outcome achievements while marking a playoff bye as partial coverage", () => {
    const bye = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 25, "4034": 10, "6801": 10 }, 45
    );
    const win = makeMatchup(
      1, 2, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 25, "4034": 10, "6801": 10 }, 45
    );
    const opponent = makeMatchup(
      2, 2, ["5849", "5892", "7564"], ["5849", "5892", "7564"],
      { "5849": 40, "5892": 0, "7564": 0 }, 40
    );
    const data = [makeLeague({ weeks: [
      { week: 1, matchup: bye },
      { week: 2, matchup: win, opponent },
    ] })];

    const achievement = findAchievement(data, "all-by-myself");
    expect(achievement.events.map((event) => event.week)).toEqual([2]);
    expect(achievement.unavailable).toBeUndefined();
  });

  it("does not warn about a missing opponent when known starter scores rule out the badge", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 25, "4034": 24 }, 49
    );
    const data = [makeLeague({ weeks: [{ week: 1, matchup }] })];
    const achievement = findAchievement(data, "all-by-myself");
    expect(achievement.events).toEqual([]);
    expect(achievement.unavailable).toBeUndefined();
  });

  it("uses rookie-year metadata for rookie scoring tiers and reports missing rookie metadata", () => {
    const rookieWeek = makeMatchup(
      1, 1, ["11566", "4034", "6801"], ["11566", "4034", "6801"],
      { "11566": 41, "4034": 20, "6801": 10 }, 71
    );
    const unknownRookieWeek = makeMatchup(
      1, 2, ["4046", "unknown-player-id", "6801"],
      ["4046", "unknown-player-id", "6801"],
      { "4046": 10, "unknown-player-id": 35, "6801": 10 }, 55
    );
    const data = [makeLeague({ weeks: [
      { week: 1, matchup: rookieWeek },
      { week: 2, matchup: unknownRookieWeek },
    ] })];

    const achievement = findAchievement(data, "rookie-sensation");
    expect(achievement.events).toHaveLength(1);
    expect(achievement.events[0].tier).toBe(3);
    expect(achievement.events[0].detail).toContain("Jayden Daniels");
    expect(achievement.unavailable).toBeUndefined();
  });

  it("does not warn for nonqualifying or previously scoring players, and retains verified rookie events", () => {
    const previous = makeMatchup(1, 1, ["unknown-player-id"], ["unknown-player-id"], { "unknown-player-id": 12 }, 12);
    const current = makeMatchup(1, 1, ["11566", "unknown-player-id", "another-unknown"], ["11566", "unknown-player-id", "another-unknown"],
      { "11566": 35, "unknown-player-id": 45, "another-unknown": 30 }, 110);
    const data = [
      makeLeague({ season: "2023", slots: ["QB"], weeks: [{ week: 1, matchup: previous }] }),
      makeLeague({ season: "2024", slots: ["QB", "RB", "WR"], weeks: [{ week: 1, matchup: current }] }),
    ];
    const achievement = findAchievement(data, "rookie-sensation");
    expect(achievement.events).toEqual([expect.objectContaining({ year: 2024, tier: 1, detail: expect.stringContaining("Jayden Daniels") })]);
  });

  it("keeps a verified rookie event even when another starter could qualify", () => {
    const matchup = makeMatchup(1, 1, ["11566", "unknown-player-id"], ["11566", "unknown-player-id"],
      { "11566": 35, "unknown-player-id": 45 }, 80);
    const achievement = findAchievement([makeLeague({ slots: ["QB", "RB"], weeks: [{ week: 1, matchup }] })], "rookie-sensation");
    expect(achievement.events[0]).toMatchObject({ tier: 1, detail: expect.stringContaining("Jayden Daniels") });
  });

  it("does not infer wins when matchup IDs or opponent scores are missing", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 30, "4034": 0, "6801": 0 }, 30
    );
    matchup.matchup_id = undefined;
    const data = [makeLeague({ weeks: [{ week: 1, matchup }] })];

    const achievement = findAchievement(data, "all-by-myself");
    expect(achievement.events).toHaveLength(0);
    expect(achievement.unavailable).toContain("verified two-team matchup");
  });

  it("keeps overridden custom scoring unavailable instead of treating it as standard player points", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 80, "6801": 10 }, 110
    );
    matchup.custom_points = { "4034": 80 };
    const data = [makeLeague({ weeks: [{ week: 1, matchup }] })];

    const achievement = findAchievement(data, "starter-rb-explosion");
    expect(achievement.events).toHaveLength(0);
    expect(achievement.unavailable).toContain("custom point overrides");
  });

  it("does not treat season-level reserve players as historically eligible bench options", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801", "6813"],
      { "4046": 20, "4034": 20, "6801": 20, "6813": 100 }, 60
    );
    const laterWeek = makeMatchup(
      1, 2, ["4046", "4034", "6801"], ["4046", "4034", "6801"],
      { "4046": 20, "4034": 20, "6801": 20 }, 60
    );
    const data = [makeLeague({ weeks: [
      { week: 1, matchup },
      { week: 2, matchup: laterWeek },
    ] })];
    (data[0].rosters[0] as unknown as { reserve: string[] }).reserve = ["6813"];

    const achievement = findAchievement(data, "benchwarmer-all-star");
    expect(achievement.events).toHaveLength(0);
    expect(achievement.unavailable).toBeUndefined();
  });

  it("evaluates bench totals and thresholds when the only uncertain reserve scored zero", () => {
    const matchup = makeMatchup(
      1, 1, ["4046", "4034", "6801"], ["4046", "4034", "6801", "6813", "6794"],
      { "4046": 20, "4034": 20, "6801": 20, "6813": 0, "6794": 35 }, 60
    );
    const data = [makeLeague({ weeks: [{ week: 1, matchup }] })];
    (data[0].rosters[0] as unknown as { reserve: string[] }).reserve = ["6813"];
    const badge = findAchievement(data, "benchwarmer-all-star");
    expect(badge.events).toEqual([expect.objectContaining({ week: 1, tier: 1 })]);
    expect(findAchievement(data, "lineup-genius").unavailable).toBeUndefined();
  });

  it("removes the discontinued lineup awards", () => {
    const ids = getLineupAchievements([], USER_ID).map((badge) => badge.id);
    expect(ids).not.toEqual(expect.arrayContaining([
      "twenty-one-club", "duck-pond", "negative-nancy", "empty-seat",
      "empty-seat-full-regret", "nearly-perfect", "points-left-on-table",
    ]));
  });
});
