import LeagueData from "../Interfaces/LeagueData";

type Stats = Record<string, Record<string, number>>;

function league(weeks: Array<{ week: number; starters: string[] }>, season = "2024"): LeagueData {
  return {
    season,
    status: "complete",
    nflSeasonInfo: { season: "2025", week: 1 },
    roster_positions: ["QB", "WR", "DEF", "BN"],
    rosters: [{ roster_id: 1, owner_id: "user" }],
    matchupInfo: weeks.map(({ week, starters }) => ({
      week, matchups: [{ roster_id: 1, matchup_id: 1, starters }],
    })),
  } as unknown as LeagueData;
}

function response(data: Stats, ok = true) {
  return { ok, status: ok ? 200 : 503, json: async () => data };
}

describe("weekly touchdown achievements", () => {
  let getAchievements: typeof import("./AchievementTouchdowns").getTouchdownAchievements;
  let mockFetch: jest.Mock;

  beforeEach(() => {
    jest.resetModules();
    getAchievements = require("./AchievementTouchdowns").getTouchdownAchievements;
    mockFetch = jest.fn();
    global.fetch = mockFetch;
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it("counts player credits and distinct DST touchdowns, not overlapping aggregates", async () => {
    mockFetch.mockResolvedValue(response({
      "4984": { gp: 1, pass_td: 4, rush_td: 1 },
      "1234": { gp: 1, rec_td: 3 },
      CHI: { gp: 1, def_td: 1, def_st_td: 1, misc_td: 1, td: 9, fum_rec_ez_tds: 1 },
    }));
    const cards = await getAchievements([league([{ week: 1, starters: ["4984", "1234", "CHI"] }])], "user");
    expect(cards[0].events).toEqual([{ year: 2024, week: 1, tier: 2, detail: "10 starter-credited touchdowns" }]);
    expect(cards[1].events).toEqual([]);
    expect(mockFetch).toHaveBeenCalledWith("https://api.sleeper.app/v1/stats/nfl/regular/2024/1");
  });

  it("awards only the highest threshold including sparse played zero stats", async () => {
    const totals = [0, 1, 2, 3, 6, 8, 10, 12];
    mockFetch.mockImplementation((url: string) => {
      const week = Number(url.split("/").pop());
      return Promise.resolve(response({ "1": { gp: 1, pass_td: totals[week - 1] }, "2": { gp: 1 }, SF: { gp: 1 } }));
    });
    const cards = await getAchievements([league(totals.map((_, i) => ({ week: i + 1, starters: ["1", "2", "SF"] })))], "user");
    expect(cards[0].events.map((event) => [event.week, event.tier])).toEqual([[5, 0], [6, 1], [7, 2], [8, 3]]);
    expect(cards[1].events.map((event) => [event.week, event.tier])).toEqual([[1, 3], [2, 2], [3, 1], [4, 0]]);
  });

  it("skips current and future weeks even if the league says complete", async () => {
    mockFetch.mockResolvedValue(response({ "1": { gp: 1 }, "2": { gp: 1 }, SF: { gp: 1 } }));
    const current = league([1, 2, 3].map((week) => ({ week, starters: ["1", "2", "SF"] })), "2025");
    (current.nflSeasonInfo as any).week = 2;
    const cards = await getAchievements([current], "user");
    expect(cards[1].events.map((event) => event.week)).toEqual([1]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("skips unknown player stats but counts an empty starter slot as zero", async () => {
    mockFetch.mockImplementation((url: string) => {
      const week = Number(url.split("/").pop());
      const second: Record<string, number> | undefined =
        week === 2 ? undefined : week === 3 ? { gms_active: 1 } : { gp: 1 };
      return Promise.resolve(response({ "1": { gp: 1 }, ...(second ? { "2": second } : {}), SF: { gp: 1 } }));
    });
    const cards = await getAchievements([league([
      { week: 1, starters: ["1", "2", "SF"] },
      { week: 2, starters: ["1", "2", "SF"] },
      { week: 3, starters: ["1", "2", "SF"] },
      { week: 4, starters: ["1", "0", "SF"] },
    ])], "user");
    expect(cards[1].events.map((event) => event.week)).toEqual([1, 4]);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("could not be evaluated"),
      expect.stringContaining("2024 week 2")
    );
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("awards zero touchdowns for an entirely empty lineup without fetching stats", async () => {
    const cards = await getAchievements([league([{ week: 1, starters: ["0", "0", "0"] }])], "user");
    expect(cards[1].events).toEqual([{ year: 2024, week: 1, tier: 3, detail: "0 starter-credited touchdowns" }]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("reports failed or malformed weekly responses and retries failures", async () => {
    mockFetch.mockResolvedValueOnce(response({}, false)).mockResolvedValueOnce(response({}));
    const input = [league([{ week: 1, starters: ["1", "2", "SF"] }])];
    await expect(getAchievements(input, "user")).rejects.toThrow("HTTP 503");
    await expect(getAchievements(input, "user")).rejects.toThrow("invalid weekly stats");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("reports a failed request even when another week is valid", async () => {
    mockFetch.mockImplementation((url: string) => Promise.resolve(
      url.endsWith("/1") ? response({ "1": { gp: 1 }, "2": { gp: 1 }, SF: { gp: 1 } }) : response({}, false)
    ));
    await expect(getAchievements([league([
      { week: 1, starters: ["1", "2", "SF"] },
      { week: 2, starters: ["1", "2", "SF"] },
    ])], "user")).rejects.toThrow("2024 week 2");
  });

  it("shares one cached request per week across simultaneous users and calls", async () => {
    mockFetch.mockResolvedValue(response({ "1": { gp: 1 }, "2": { gp: 1 }, SF: { gp: 1 } }));
    const input = [league([{ week: 1, starters: ["1", "2", "SF"] }])];
    await Promise.all([getAchievements(input, "user"), getAchievements(input, "user")]);
    await getAchievements(input, "user");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("limits simultaneous weekly requests", async () => {
    let active = 0;
    let peak = 0;
    mockFetch.mockImplementation(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return response({ "1": { gp: 1 }, "2": { gp: 1 }, SF: { gp: 1 } });
    });
    const weeks = Array.from({ length: 10 }, (_, i) => ({ week: i + 1, starters: ["1", "2", "SF"] }));
    await getAchievements([league(weeks)], "user");
    expect(peak).toBe(4);
    expect(mockFetch).toHaveBeenCalledTimes(10);
  });

  it("treats malformed touchdown values as missing, not zero", async () => {
    mockFetch.mockResolvedValue(response({ "1": { gp: 1, pass_td: -1 }, "2": { gp: 1 }, SF: { gp: 1 } }));
    const cards = await getAchievements([league([{ week: 1, starters: ["1", "2", "SF"] }])], "user");
    expect(cards[1].events).toHaveLength(0);
    expect(cards[1].unavailable).toContain("missing or incomplete");
  });
});
