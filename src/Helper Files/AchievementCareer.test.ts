import LeagueData from "../Interfaces/LeagueData";
import yearTrollData from "../Data/yearTrollData.json";
import archivedLeagueData from "../Data/Sleeper Data";
import { getCareerAchievements } from "./AchievementCareer";
import brownsHelmet from "../Components/Images/Browns Helmet.png";

type Score = [number, number];

function season(year: number, scores: Array<Score | null>, options: { activeWeek?: number; owners?: string[] } = {}): LeagueData {
  const owners = options.owners || ["me", "opponent"];
  const matchups = scores.map((score, i) => ({
    week: i + 1,
    matchups: score ? owners.map((_, index) => ({
      roster_id: index + 1, matchup_id: Math.floor(index / 2) + 1,
      points: index === 0 ? score[0] : score[1],
    })) : [],
  }));
  const wins = scores.filter(s => s && s[0] > s[1]).length;
  const losses = scores.filter(s => s && s[0] < s[1]).length;
  const ties = scores.filter(s => s && s[0] === s[1]).length;
  const rosters = owners.map((owner_id, index) => ({
    owner_id, roster_id: index + 1,
    settings: { wins: index % 2 ? losses : wins, losses: index % 2 ? wins : losses, ties, fpts: index % 2 ? 80 : 100, fpts_decimal: 0 },
  }));
  return {
    season: String(year), status: options.activeWeek ? "in_season" : "complete",
    settings: { start_week: 1, playoff_week_start: scores.length + 1, playoff_teams: Math.floor(owners.length / 2), playoff_seed_type: 0 },
    nflSeasonInfo: { season: String(year), week: options.activeWeek || scores.length + 4, season_type: "regular" },
    rosters, matchupInfo: matchups,
  } as unknown as LeagueData;
}

const badge = (data: LeagueData[], id: string, user = "me") =>
  getCareerAchievements(data, user).find(a => a.id === id)!;

describe("career achievements", () => {
  it("uses the Browns helmet for Uh Oh, Stinky without changing its winless-season condition", () => {
    const achievement = badge([season(2024, [[80, 100], [90, 100]])], "winless-wonder");
    expect(achievement).toMatchObject({ name: "Uh Oh, Stinky", image: brownsHelmet });
    expect(achievement.events).toEqual([expect.objectContaining({ year: 2024 })]);
    expect(badge([season(2024, [[80, 100], [100, 90]])], "winless-wonder").events).toEqual([]);
  });

  it("breaks streaks at ties and missing weeks, and excludes the active week", () => {
    const data = [season(2025, [[130, 100], [130, 100], [100, 100], [130, 100], null, [130, 100], [130, 100], [130, 100]], { activeWeek: 8 })];
    expect(badge(data, "on-a-heater").events).toEqual([]);
    expect(badge(data, "point-machine").events).toEqual([]);
    expect(badge(data, "rent-free").events).toEqual([]);
  });

  it("retains each qualifying streak week across seasons, without bridging skipped seasons", () => {
    const data = [
      season(2020, [[130, 100], [130, 100], [130, 100]]),
      season(2021, [[130, 100], [130, 100], [130, 100], [130, 100]]),
      season(2023, [[130, 100], [130, 100]]),
    ];
    expect(badge(data, "on-a-heater").events.map(({ year, week, tier }) => ({ year, week, tier }))).toEqual([
      { tier: 0, year: 2020, week: 3 }, { tier: 0, year: 2021, week: 1 },
      { tier: 1, year: 2021, week: 2 }, { tier: 1, year: 2021, week: 3 },
      { tier: 2, year: 2021, week: 4 },
    ]);
    expect(badge(data, "league-veteran").events[0]).toMatchObject({ tier: 0, year: 2023, week: 1 });
    expect(badge(data, "rent-free").events.map(({ year, week, tier }) => ({ year, week, tier }))).toEqual([
      { tier: 0, year: 2021, week: 1 }, { tier: 1, year: 2021, week: 2 },
      { tier: 2, year: 2021, week: 3 }, { tier: 3, year: 2021, week: 4 },
    ]);
    expect(badge(data, "perfect-regular-season").events.map(event => event.year)).toEqual([2020, 2021, 2023]);
  });

  it("uses the opponent's preceding streak and score changes only across adjacent weeks", () => {
    const data = [season(2024, [[50, 100], [50, 100], [50, 100], [50, 100], [130, 100], null, [20, 100]])];
    expect(badge(data, "streak-stopper").events[0]).toMatchObject({ tier: 0, week: 5 });
    expect(badge(data, "bounce-back").events[0]).toMatchObject({ tier: 3, week: 5 });
    expect(badge(data, "the-collapse").events).toEqual([]);
    expect(badge(data, "streak-stopper").events[0].detailParts?.filter(part => typeof part !== "string"))
      .toEqual([{ userId: "opponent" }, { userId: "opponent" }]);
    expect(badge(data, "bounce-back").events[0].detailParts).toBeUndefined();
  });

  it("continues score streaks through ties and counts weekly highs and lows per season", () => {
    const high = [season(2024, [[121, 100], [121, 121], [121, 100], [120, 100], [121, 100]])];
    expect(badge(high, "point-machine").events.map(e => e.week)).toEqual([3]);
    expect(badge(high, "weekly-royalty").events).toEqual([expect.objectContaining({ week: 5, tier: 2, detail: "5 highest-scoring weeks in 2024." })]);
    expect(badge(high, "on-a-heater").events.map(e => e.week)).toEqual([5]);
    const low = [season(2024, [[79, 100], [79, 79], [79, 100], [80, 100]])];
    expect(badge(low, "power-outage").events.map(e => e.week)).toEqual([3]);
    expect(badge(low, "weekly-garbage-collector").events).toEqual([expect.objectContaining({ week: 4, tier: 1, detail: "4 lowest-scoring weeks in 2024." })]);
    expect(badge(low, "cold-as-ice").events).toEqual([]);
  });

  it("uses four medal tiers and preserves separate score swings", () => {
    const data = [season(2024, [[30, 100], [110, 100], [50, 100], [110, 100], [20, 100]])];
    for (const id of ["bounce-back", "ring-collector", "rent-free", "always-bridesmaid"]) {
      expect(badge(data, id).tiers.map(t => t.label)).toEqual(["Bronze", "Silver", "Gold", "Platinum"]);
    }
    expect(badge(data, "bounce-back").events.map(e => [e.week, e.tier])).toEqual([[2, 3], [4, 1]]);
    expect(badge(data, "the-collapse").events.map(e => [e.week, e.tier])).toEqual([[3, 1], [5, 3]]);
  });

  it.each([
    ["point-machine", [3, 4, 5, 6], [121, 100] as Score],
    ["power-outage", [3, 4, 5, 6], [79, 100] as Score],
    ["rent-free", [4, 5, 6, 7], [121, 100] as Score],
  ])("awards %s at the requested consecutive-week thresholds", (id, thresholds, score) => {
    thresholds.forEach((threshold, tier) => {
      const event = badge([season(2024, Array.from({ length: threshold }, () => score))], id).events.slice(-1)[0];
      expect(event).toMatchObject({ week: threshold, tier });
    });
  });

  it("counts nonconsecutive weekly highs and lows separately in each season", () => {
    const data = [
      season(2023, [[110, 100], [90, 100], [110, 100], [90, 100], [110, 100], [90, 100]]),
      season(2024, [[110, 100], [90, 100], [110, 100], [90, 100]]),
    ];
    expect(badge(data, "weekly-royalty").events).toEqual([
      expect.objectContaining({ year: 2023, week: 5, tier: 0, detail: "3 highest-scoring weeks in 2023." }),
    ]);
    expect(badge(data, "weekly-garbage-collector").events).toEqual([
      expect.objectContaining({ year: 2023, week: 6, tier: 0, detail: "3 lowest-scoring weeks in 2023." }),
    ]);
  });

  it.each([
    ["weekly-royalty", [110, 100] as Score, [90, 100] as Score],
    ["weekly-garbage-collector", [90, 100] as Score, [110, 100] as Score],
  ])("awards %s at each seasonal count", (id, qualifying, other) => {
    [3, 4, 5, 6].forEach((count, tier) => {
      const scores = Array.from({ length: count * 2 }, (_, index) => index % 2 === 0 ? qualifying : other);
      expect(badge([season(2024, scores)], id).events[0]).toMatchObject({ tier });
    });
  });

  it("includes comparable playoff weeks, but skips unpaired playoff matchups", () => {
    const league = season(2024, [[110, 100], [110, 100]]);
    league.matchupInfo.push(
      { week: 3, matchups: league.matchupInfo[0].matchups.map(row => ({
        ...row, points: row.roster_id === 1 ? 120 : 100,
      })) },
      { week: 4, matchups: league.matchupInfo[0].matchups.map(row => ({
        ...row, matchup_id: row.roster_id, points: row.roster_id === 1 ? 130 : 100,
      })) },
    );
    expect(badge([league], "weekly-royalty").events).toEqual([
      expect.objectContaining({ week: 3, tier: 0, detail: "3 highest-scoring weeks in 2024." }),
    ]);
  });

  it("reports each alternating run from its start through the breaking week", () => {
    const alternating: Score[] = [[110, 100], [90, 100], [110, 100], [90, 100], [110, 100], [90, 100], [110, 100]];
    const completed = season(2024, [...alternating, [110, 100]]);
    expect(badge([completed], "roller-coaster").events).toEqual([
      expect.objectContaining({ week: 7, tier: 3, detail: "7 alternating results: 2024 Week 1 through 2024 Week 7; broken in 2024 Week 8." }),
    ]);
    [4, 5, 6, 7].forEach((length, tier) => {
      expect(badge([season(2024, alternating.slice(0, length))], "roller-coaster").events[0])
        .toMatchObject({ week: length, tier });
    });
    const ongoing = season(2024, alternating.slice(0, 4));
    expect(badge([ongoing], "roller-coaster").events).toEqual([
      expect.objectContaining({ week: 4, tier: 0, detail: expect.stringContaining("ongoing") }),
    ]);
    const gap = season(2024, [...alternating.slice(0, 4), null, [110, 100]]);
    expect(badge([gap], "roller-coaster").events[0].detail).toContain("next result unavailable");
  });

  it("uses inclusive thresholds for streak stopping and score swings", () => {
    [4, 5, 6, 7].forEach((length, tier) => {
      const scores: Score[] = [...Array.from({ length }, () => [50, 100] as Score), [110, 100]];
      expect(badge([season(2024, scores)], "streak-stopper").events[0]).toMatchObject({ tier });
    });
    [50, 60, 70, 80].forEach((change, tier) => {
      expect(badge([season(2024, [[50, 100], [50 + change, 100]])], "bounce-back").events[0]).toMatchObject({ tier });
      expect(badge([season(2024, [[100, 100], [100 - change, 100]])], "the-collapse").events[0]).toMatchObject({ tier });
    });
    expect(badge([], "ring-collector").tiers.map(t => t.requirement)).toEqual(["2", "3", "4", "5"]);
  });

  it("records cumulative tiers once each, rather than duplicating them in later weeks", () => {
    const data = [season(2024, Array.from({ length: 26 }, () => [130, 100] as Score))];
    expect(badge(data, "favorite-victim").events.map(e => [e.week, e.tier])).toEqual([[5, 0], [10, 1], [15, 2], [20, 3]]);
    expect(badge(data, "win-collector").events.map(e => [e.week, e.tier])).toEqual([[25, 0]]);
    expect(badge(data, "win-collector").progress).toBe("26 regular-season wins.");
    expect(badge(data, "loss-collector").progress).toBe("0 regular-season losses.");
    expect(badge(data, "point-collector").progress).toBe("3380.00 regular-season points.");
    expect(badge(data, "league-veteran").progress).toBe("1 season played.");
  });

  it("requires complete regular-season results and official final places", () => {
    const owners = yearTrollData.find(y => y.year === 2019)!.data.map(p => p.sleeper_id);
    const champion = "473932605763350528";
    owners.splice(owners.indexOf(champion), 1);
    owners.unshift(champion);
    const league = season(2019, [[130, 80], [125, 80]], { owners });
    league.league_id = "473933553562808320";
    const finalWeek = league.settings.playoff_week_start + 2;
    league.matchupInfo.push({ week: finalWeek, matchups: league.matchupInfo[0].matchups });
    expect(badge([league], "ring-collector", champion).events).toEqual([]);
    expect(badge([league], "perfect-regular-season", champion).events).toHaveLength(1);
    expect(badge([league], "points-champion", champion).events).toHaveLength(1);
    league.league_id = "different-league";
    expect(badge([league], "ring-collector", champion).events).toEqual([]);
    league.league_id = "473933553562808320";
    league.matchupInfo[1].matchups.pop();
    expect(badge([league], "perfect-regular-season", champion).events).toEqual([]);
    expect(badge([league], "ring-collector", champion).events).toEqual([]);
    league.matchupInfo[1].matchups = league.matchupInfo[0].matchups;
    league.matchupInfo[2].matchups = [];
    expect(badge([league], "ring-collector", champion).events).toEqual([]);
    expect(badge([league], "one-and-done", champion).notImplemented).toBe(true);
  });

  it("removes the discontinued career awards and renames the butler awards", () => {
    const badges = getCareerAchievements([], "me");
    expect(badges.map(item => item.id)).not.toEqual(expect.arrayContaining([
      "back-from-dead", "champion", "repeat-offender", "playoff-regular", "first-blood",
      "rivalry", "everybody-gets-one", "complete-collection",
    ]));
    expect(badges.find(item => item.id === "porcelain-throne")!.name).toBe("Butler Duty");
    expect(badges.find(item => item.id === "frequent-flusher")!.name).toBe("Butler Believe It");
  });

  it("recognizes recorded champions and repeat runner-up finishes in archived seasons", () => {
    const champion = badge(archivedLeagueData, "ring-collector", "473932605763350528");
    const runner = badge(archivedLeagueData, "always-bridesmaid", "473933351699345408");
    expect(champion.events[0]).toMatchObject({ year: 2022, tier: 0 });
    expect(runner.events[0]).toMatchObject({ year: 2020, tier: 0 });
  });
});
