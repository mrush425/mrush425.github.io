import archivedLeagueData from "../Data/Sleeper Data";
import { getBowlAchievements } from "./AchievementBowls";
import { BOWL_NAMES, getBowlParticipants, getBowlWinner } from "./HelperMethods";
import * as bowlHelpers from "./HelperMethods";

const season = archivedLeagueData.find(league => league.season === "2021")!;
const badge = (data: typeof archivedLeagueData, userId: string, name: string) =>
  getBowlAchievements(data, userId).find(achievement => achievement.name === name)!;

describe("bowl achievements", () => {
  it("awards each recorded bowl winner and not the loser", () => {
    for (const name of BOWL_NAMES) {
      const [winner, loser, result] = getBowlWinner(name, season);
      expect(winner).toBeDefined();
      expect(loser).toBeDefined();
      expect(badge([season], winner!.user_id, name).events).toEqual([
        { tier: 0, year: 2021, week: season.settings.playoff_week_start + 2, detail: result },
      ]);
      expect(badge([season], loser!.user_id, name).events).toEqual([]);
    }
  });

  it("advances tiers with repeated bowl wins in chronological order", () => {
    const name = "Koozie Bowl";
    const [winner, loser, result] = getBowlWinner(name, season);
    const participants = jest.spyOn(bowlHelpers, "getBowlParticipants").mockReturnValue([winner, loser]);
    const bowlWinner = jest.spyOn(bowlHelpers, "getBowlWinner").mockReturnValue([winner, loser, result]);
    const seasons = [2025, 2021, 2023, 2022, 2024].map(year => ({
      ...season, season: String(year), nflSeasonInfo: { ...season.nflSeasonInfo, season: "2026" },
    }));
    expect(badge(seasons, winner!.user_id, name).events.map(event => [event.year, event.tier]))
      .toEqual([[2021, 0], [2022, 1], [2023, 2], [2024, 2], [2025, 3]]);
    participants.mockRestore();
    bowlWinner.mockRestore();
  });

  it.each(["Koozie Bowl", "Butler Bowl"])("uses both weeks for the %s", name => {
    const [first, second] = getBowlParticipants(name, season);
    const firstRoster = season.rosters.find(roster => roster.owner_id === first!.user_id)!;
    const secondRoster = season.rosters.find(roster => roster.owner_id === second!.user_id)!;
    const start = season.settings.playoff_week_start;
    const modified = {
      ...season,
      matchupInfo: season.matchupInfo.map(entry => ({
        ...entry,
        matchups: entry.matchups.map(matchup => {
          if (entry.week !== start + 1 && entry.week !== start + 2) return matchup;
          if (matchup.roster_id === firstRoster.roster_id)
            return { ...matchup, points: entry.week === start + 1 ? 200 : 50 };
          if (matchup.roster_id === secondRoster.roster_id) return { ...matchup, points: 100 };
          return matchup;
        }),
      })),
    };
    expect(badge([modified], first!.user_id, name).events[0]).toMatchObject({
      year: 2021, week: start + 2, detail: expect.stringContaining("250 - 200"),
    });
    expect(badge([modified], second!.user_id, name).events).toEqual([]);
  });

  it("does not award active, future, or incomplete results", () => {
    const name = "Koozie Bowl";
    const [winner] = getBowlWinner(name, season);
    const finalWeek = season.settings.playoff_week_start + 2;
    for (const week of [finalWeek - 1, finalWeek]) {
      const ongoing = {
        ...season, status: "in_season",
        nflSeasonInfo: { ...season.nflSeasonInfo, season: season.season, week },
      };
      expect(badge([ongoing], winner!.user_id, name).events).toEqual([]);
    }
    const incomplete = { ...season, matchupInfo: season.matchupInfo.filter(entry => entry.week !== finalWeek - 1) };
    const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
    expect(badge([incomplete], winner!.user_id, name).events).toEqual([]);
    expect(warning).toHaveBeenCalledWith(expect.stringContaining("scores are missing"));
    warning.mockRestore();
    expect(badge([{ ...season, users: [] }], winner!.user_id, name).events).toEqual([]);
  });
});
