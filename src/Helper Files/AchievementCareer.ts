import { Achievement, AchievementEvent } from "../Interfaces/Achievement";
import LeagueData from "../Interfaces/LeagueData";
import yearData from "../Data/yearData.json";
import { compareRostersByRegularSeasonFinish, getOverallPlace } from "./HelperMethods";
import { achievementDetail, trollReference } from "./AchievementDetails";
import brownsHelmet from "../Components/Images/Browns Helmet.png";

type Game = {
  year: number; week: number; start: number; end: number;
  opponent: string; points: number; against: number; result: "W" | "L" | "T";
};

const consecutive = (a: Game, b: Game) =>
  a.year === b.year ? b.week === a.week + 1 :
    b.year === a.year + 1 && a.week === a.end && b.week === b.start;

const completed = (league: LeagueData, week: number) => {
  if (league.status === "complete") return true;
  const state = league.nflSeasonInfo;
  if (!state || !Number.isFinite(Number(state.season))) return false;
  if (Number(state.season) > Number(league.season)) return true;
  return state.season === league.season && Number.isFinite(state.week) && week < state.week;
};

/**
 * Weekly and career game statistics use head-to-head regular-season games.
 * Season placements come from the project's recorded final standings, not the
 * raw Sleeper matchup IDs (which do not identify championship brackets).
 */
export function getCareerAchievements(data: LeagueData[], userId: string): Achievement[] {
  const achievements: Achievement[] = [];
  const byId = new Map<string, Achievement>();
  const thresholdsById = new Map<string, number[]>();
  const define = (id: string, name: string, category: string, description: string,
    requirements: string[], emoji: string, notImplemented = false) => {
    const achievement: Achievement = {
      id, name, category, description, emoji,
      ...(id === "winless-wonder" ? { image: brownsHelmet } : {}),
      tiers: requirements.map((requirement, index) => ({
        label: requirements.length === 1 ? "Unlocked" :
          ["Bronze", "Silver", "Gold", "Platinum"][index],
        requirement,
      })),
      events: [], ...(notImplemented ? { notImplemented: true } : {}),
    };
    achievements.push(achievement);
    byId.set(id, achievement);
  };
  const cumulative = new Set([
    "ring-collector", "always-bridesmaid", "frequent-flusher",
    "league-veteran", "win-collector", "loss-collector", "point-collector",
    "favorite-victim", "arch-nemesis",
  ]);
  const add = (id: string, value: number, event: Omit<AchievementEvent, "tier">) => {
    const thresholds = thresholdsById.get(id)!;
    const tier = thresholds.reduce((best, threshold, index) => value >= threshold ? index : best, -1);
    if (tier < 0) return;
    const badge = byId.get(id)!;
    if (cumulative.has(id)) {
      if (badge.events.some(previous => previous.tier >= tier)) return;
      badge.events.push({ ...event, tier });
      return;
    }
    const index = badge.events.findIndex(previous => previous.year === event.year && previous.week === event.week);
    if (index < 0) badge.events.push({ ...event, tier });
    else if (tier > badge.events[index].tier) badge.events[index] = { ...event, tier };
  };
  const defs: Array<[string, string, string, string, number[], string]> = [
    ["on-a-heater", "On a Heater", "Streaks", "Consecutive regular-season wins", [3, 5, 7, 9], "🔥"],
    ["cold-as-ice", "Cold as Ice", "Streaks", "Consecutive regular-season losses", [3, 5, 7, 9], "🧊"],
    ["point-machine", "Point Machine", "Streaks", "Consecutive regular-season weeks above 120 points", [3, 4, 5, 6], "⚙️"],
    ["power-outage", "Power Outage", "Streaks", "Consecutive regular-season weeks below 80 points", [3, 4, 5, 6], "🔌"],
    ["roller-coaster", "Roller Coaster", "Streaks", "Consecutive alternating wins and losses", [4, 5, 6, 7], "🎢"],
    ["weekly-royalty", "Weekly Royalty", "Season", "Weeks in one season tied for or holding the league's high score", [3, 4, 5, 6], "👑"],
    ["weekly-garbage-collector", "Weekly Garbage Collector", "Season", "Weeks in one season tied for or holding the league's low score", [3, 4, 5, 6], "🗑️"],
    ["streak-stopper", "Streak Stopper", "Streaks", "Beat an opponent after their consecutive wins", [4, 5, 6, 7], "🛑"],
    ["bounce-back", "Bounce Back", "Streaks", "Increase in score from the previous consecutive week", [50, 60, 70, 80], "📈"],
    ["the-collapse", "The Collapse", "Streaks", "Decrease in score from the previous consecutive week", [50, 60, 70, 80], "📉"],
    ["ring-collector", "Ring Collector", "Playoffs", "Career championships", [2, 3, 4, 5], "💍"],
    ["always-bridesmaid", "Always Bridesmaid", "Playoffs", "Career runner-up finishes", [2, 3, 4, 5], "🥈"],
    ["porcelain-throne", "Butler Duty", "Playoffs", "Finish last overall", [1], "🤵"],
    ["frequent-flusher", "Butler Believe It", "Playoffs", "Career last-place finishes", [2, 3, 4, 5], "🛎️"],
    ["one-and-done", "One and Done", "Playoffs", "Lose the first championship-bracket game", [1], "🚪"],
    ["playoff-choke", "Playoff Choke", "Playoffs", "Top regular-season seed fails to win the championship", [1], "😰"],
    ["underdog-champion", "Underdog Champion", "Playoffs", "Win the championship from the lowest playoff seed", [1], "🐕"],
    ["regular-season-royalty", "Regular Season Royalty", "Season", "Finish first in the regular-season standings", [1], "👑"],
    ["perfect-regular-season", "Perfect Regular Season", "Season", "Win every regular-season game", [1], "💯"],
    ["winless-wonder", "Uh Oh, Stinky", "Season", "Lose every regular-season game", [1], "🙃"],
    ["points-champion", "Points Champion", "Season", "Score the most regular-season points", [1], "🎯"],
    ["league-punching-bag", "League Punching Bag", "Season", "Have the most regular-season points scored against you", [1], "🥊"],
    ["all-points-no-playoffs", "All Points No Playoffs", "Season", "Lead the league in points but miss the championship bracket", [1], "😢"],
    ["schedule-merchant", "Schedule Merchant", "Season", "Reach the championship bracket while scoring in the bottom half", [1], "📅"],
    ["worst-to-first", "Worst to First", "Season", "Finish last overall, then win the championship the next season", [1], "🚀"],
    ["league-veteran", "League Veteran", "Career", "Seasons with a completed regular-season game", [3, 5, 10, 15], "🎖️"],
    ["win-collector", "Win Collector", "Career", "Regular-season wins", [25, 50, 100, 150], "✅"],
    ["loss-collector", "Loss Collector", "Career", "Regular-season losses", [25, 50, 100, 150], "❌"],
    ["point-collector", "Point Collector", "Career", "Points in completed regular-season games", [5000, 10000, 20000, 30000], "💰"],
    ["favorite-victim", "Favorite Victim", "Career", "Regular-season wins against one opponent", [5, 10, 15, 20], "🎯"],
    ["arch-nemesis", "Arch-Nemesis", "Career", "Regular-season losses against one opponent", [5, 10, 15, 20], "😈"],
    ["rent-free", "Rent Free", "Career", "Consecutive meetings won against one opponent", [4, 5, 6, 7], "🏠"],
  ];
  defs.forEach(([id, name, category, description, thresholds, emoji]) => {
    thresholdsById.set(id, thresholds);
    define(id, name, category, description, thresholds.map(String), emoji, id === "one-and-done");
  });

  const leagues = [...data].filter(l => Number.isInteger(Number(l.season)))
    .sort((a, b) => Number(a.season) - Number(b.season));
  const yearCounts = new Map<number, number>();
  leagues.forEach(l => yearCounts.set(Number(l.season), (yearCounts.get(Number(l.season)) || 0) + 1));
  const games: Game[] = [];
  const allGames = new Map<string, Game[]>();
  const weeklyTotals = new Map<number, { high: number; low: number; lastHigh?: number; lastLow?: number }>();
  let titles = 0, runners = 0, lasts = 0;
  let completeRegularSeasons = 0, seasonsWithSeeds = 0;
  let previousSeason: { year: number; last: boolean } | undefined;

  for (const league of leagues) {
    const year = Number(league.season);
    const rosters = league.rosters || [];
    const start = league.settings?.start_week > 0 ? league.settings.start_week : 1;
    const end = (league.settings?.playoff_week_start || 0) - 1;
    const myRoster = rosters.find(r => r.owner_id === userId);
    if (!myRoster || yearCounts.get(year) !== 1 || end < start || !Array.isArray(league.matchupInfo)) {
      previousSeason = undefined;
      continue;
    }
    let fullRegular = rosters.length > 1 && new Set(rosters.map(r => r.roster_id)).size === rosters.length;
    const seasonGames = new Map<string, Game[]>();
    for (let week = start; week <= end + 3; week++) {
      const entries = league.matchupInfo.filter(w => w.week === week);
      const rows = entries.length === 1 && Array.isArray(entries[0].matchups) ? entries[0].matchups : [];
      const completeRows = completed(league, week) && rosters.every(r =>
        rows.filter(m => m.roster_id === r.roster_id && typeof m.points === "number" && Number.isFinite(m.points)).length === 1);
      const scores = rosters.map(r => rows.find(m => m.roster_id === r.roster_id)?.points);
      const completePairs = completeRows && rosters.every(r => {
        const row = rows.find(m => m.roster_id === r.roster_id)!;
        return row.matchup_id != null && rows.filter(m => m.matchup_id === row.matchup_id &&
          rosters.some(roster => roster.roster_id === m.roster_id)).length === 2;
      });
      if (week <= end && !completePairs) fullRegular = false;
      if (!completed(league, week)) continue;
      if (completePairs && new Set(rosters.map(r => r.roster_id)).size === rosters.length) {
        const ownPoints = rows.find(row => row.roster_id === myRoster.roster_id)!.points;
        const weekly = weeklyTotals.get(year) || { high: 0, low: 0 };
        if (ownPoints === Math.max(...scores as number[])) { weekly.high++; weekly.lastHigh = week; }
        if (ownPoints === Math.min(...scores as number[])) { weekly.low++; weekly.lastLow = week; }
        weeklyTotals.set(year, weekly);
      }
      if (week > end) continue;
      for (const roster of rosters) {
        const row = rows.filter(m => m.roster_id === roster.roster_id);
        if (row.length !== 1 || typeof row[0].points !== "number" || !Number.isFinite(row[0].points) || row[0].matchup_id == null) continue;
        const opponents = rows.filter(m => m.matchup_id === row[0].matchup_id && m.roster_id !== roster.roster_id);
        if (opponents.length !== 1 || typeof opponents[0].points !== "number" || !Number.isFinite(opponents[0].points)) continue;
        const opponent = rosters.find(r => r.roster_id === opponents[0].roster_id);
        if (!opponent?.owner_id || !roster.owner_id) continue;
        const points = row[0].points, against = opponents[0].points;
        const game: Game = { year, week, start, end, opponent: opponent.owner_id, points, against,
          result: points > against ? "W" : points < against ? "L" : "T" };
        const list = seasonGames.get(roster.owner_id) || [];
        list.push(game);
        seasonGames.set(roster.owner_id, list);
        const history = allGames.get(roster.owner_id) || [];
        history.push(game);
        allGames.set(roster.owner_id, history);
        if (roster.owner_id === userId) games.push(game);
      }
    }
    if (!fullRegular || rosters.some(r => (seasonGames.get(r.owner_id) || []).length !== end - start + 1)) {
      previousSeason = undefined;
      continue;
    }
    completeRegularSeasons++;
    const myGames = seasonGames.get(userId)!;
    // The standard Sleeper seeding rule is the ranking used throughout this repo.
    const standardSeeds = league.settings?.playoff_seed_type === 0 &&
      league.settings.playoff_teams > 0 && league.settings.playoff_teams < rosters.length &&
      rosters.every(r => {
        const results = seasonGames.get(r.owner_id)!;
        return r.settings && [r.settings.wins, r.settings.losses, r.settings.ties, r.settings.fpts, r.settings.fpts_decimal].every(Number.isFinite) &&
          r.settings.wins === results.filter(g => g.result === "W").length &&
          r.settings.losses === results.filter(g => g.result === "L").length &&
          r.settings.ties === results.filter(g => g.result === "T").length;
      });
    if (standardSeeds) seasonsWithSeeds++;
    const seed = standardSeeds ? [...rosters].sort(compareRostersByRegularSeasonFinish).findIndex(r => r.owner_id === userId) + 1 : 0;
    const qualified = standardSeeds && seed <= league.settings.playoff_teams;
    const total = (id: string, key: "points" | "against") =>
      seasonGames.get(id)!.reduce((sum, game) => sum + game[key], 0);
    const myPoints = total(userId, "points"), myAgainst = total(userId, "against");
    const event = { year, week: end, detail: `Regular season: ${standardSeeds ? `seed ${seed}, ` : ""}${myGames.filter(g => g.result === "W").length}-${myGames.filter(g => g.result === "L").length}-${myGames.filter(g => g.result === "T").length}, ${myPoints.toFixed(2)} points, ${myAgainst.toFixed(2)} points against.` };
    if (standardSeeds && seed === 1) add("regular-season-royalty", 1, event);
    if (myGames.every(g => g.result === "W")) add("perfect-regular-season", 1, event);
    if (myGames.every(g => g.result === "L")) add("winless-wonder", 1, event);
    const highPoints = rosters.every(r => myPoints >= total(r.owner_id, "points"));
    if (highPoints) add("points-champion", 1, event);
    if (rosters.every(r => myAgainst >= total(r.owner_id, "against"))) add("league-punching-bag", 1, event);
    if (standardSeeds && highPoints && !qualified) add("all-points-no-playoffs", 1, event);
    if (qualified && rosters.filter(r => total(r.owner_id, "points") > myPoints).length >= Math.ceil(rosters.length / 2))
      add("schedule-merchant", 1, event);
    const finalWeek = league.settings.playoff_week_start + 2;
    const finalRows = league.matchupInfo.filter(w => w.week === finalWeek);
    const finalComplete = completed(league, finalWeek) && finalRows.length === 1 && rosters.every(r =>
      finalRows[0].matchups?.filter(m => m.roster_id === r.roster_id && typeof m.points === "number" && Number.isFinite(m.points)).length === 1);
    const places = rosters.map(r => getOverallPlace(r.owner_id, league.season));
    const recordedLeague = yearData.find(entry => entry.year === year)?.data.some(entry => entry.sleeper_id === league.league_id);
    const official = recordedLeague && finalComplete && places.every(p => Number.isInteger(p) && p! >= 1 && p! <= rosters.length) &&
      new Set(places).size === rosters.length;
    if (!official) { previousSeason = undefined; continue; }
    const place = getOverallPlace(userId, league.season)!;
    const champion = place === 1, last = place === rosters.length;
    const finalEvent = { year, week: finalWeek, detail: `Official final finish: ${place} of ${rosters.length}${standardSeeds ? `; regular-season seed ${seed}` : ""}.` };
    if (champion) {
      add("ring-collector", ++titles, { ...finalEvent, detail: `${titles} championships; ${finalEvent.detail}` });
      if (previousSeason?.year === year - 1 && previousSeason.last) add("worst-to-first", 1, { ...finalEvent, detail: `Last in ${year - 1}; champion in ${year}.` });
      if (qualified && seed === league.settings.playoff_teams) add("underdog-champion", 1, finalEvent);
    }
    if (place === 2) add("always-bridesmaid", ++runners, { ...finalEvent, detail: `${runners} runner-up finishes; ${finalEvent.detail}` });
    if (last) {
      add("porcelain-throne", 1, finalEvent);
      add("frequent-flusher", ++lasts, { ...finalEvent, detail: `${lasts} last-place finishes; ${finalEvent.detail}` });
    }
    if (standardSeeds && seed === 1 && !champion) add("playoff-choke", 1, finalEvent);
    previousSeason = { year, last };
  }

  games.sort((a, b) => a.year - b.year || a.week - b.week);
  allGames.forEach(history => history.sort((a, b) => a.year - b.year || a.week - b.week));
  let wins = 0, losses = 0, points = 0, winRun = 0, lossRun = 0, overRun = 0, underRun = 0, alternating = 0;
  let alternatingStart: Game | undefined;
  const years = new Set<number>();
  const rivals = new Map<string, { wins: number; losses: number; streak: number }>();
  const recordAlternating = (end: Game, length: number, start: Game, breaker?: Game, ongoing = false) => {
    const when = (game: Game) => `${game.year} Week ${game.week}`;
    const ending = breaker ? `; broken in ${when(breaker)}` : ongoing ? "; ongoing" : "; next result unavailable";
    add("roller-coaster", length, { year: end.year, week: end.week,
      detail: `${length} alternating results: ${when(start)} through ${when(end)}${ending}.` });
  };
  games.forEach((g, index) => {
    const prev = games[index - 1];
    const adjacent = !!prev && consecutive(prev, g);
    if (prev && alternatingStart && (!adjacent || g.result === "T" || g.result === prev.result)) {
      recordAlternating(prev, alternating, alternatingStart, adjacent ? g : undefined);
      alternating = 0;
      alternatingStart = undefined;
    }
    if (!adjacent) {
      winRun = lossRun = overRun = underRun = alternating = 0;
      rivals.forEach(rival => { rival.streak = 0; });
    }
    winRun = g.result === "W" ? winRun + 1 : 0;
    lossRun = g.result === "L" ? lossRun + 1 : 0;
    overRun = g.points > 120 ? overRun + 1 : 0;
    underRun = g.points < 80 ? underRun + 1 : 0;
    if (g.result !== "T") {
      if (!alternatingStart) alternatingStart = g;
      alternating++;
    }
    const opponentRef = trollReference(g.opponent);
    const eventText = `${g.result} ${g.points.toFixed(2)}–${g.against.toFixed(2)} vs ${opponentRef}.`;
    const event = { year: g.year, week: g.week, ...achievementDetail(eventText) };
    const streak = (id: string, length: number) => add(id, length, { ...event, ...achievementDetail(`${length} consecutive weeks; ${eventText}`) });
    streak("on-a-heater", winRun);
    streak("cold-as-ice", lossRun);
    streak("point-machine", overRun);
    streak("power-outage", underRun);
    if (g.result === "W") {
      const history = allGames.get(g.opponent) || [];
      const pos = history.findIndex(other => other.year === g.year && other.week === g.week);
      let opponentRun = 0, next = pos >= 0 ? history[pos] : undefined;
      for (let i = pos - 1; i >= 0 && next && history[i].result === "W" && consecutive(history[i], next); i--) {
        opponentRun++; next = history[i];
      }
      add("streak-stopper", opponentRun, { ...event, ...achievementDetail(`Ended ${opponentRef}'s ${opponentRun}-win streak; ${eventText}`) });
    }
    if (adjacent) {
      const change = g.points - prev.points;
      add("bounce-back", change, { year: g.year, week: g.week, detail: `Score rose ${change.toFixed(2)} from ${prev.points.toFixed(2)} to ${g.points.toFixed(2)}.` });
      add("the-collapse", -change, { year: g.year, week: g.week, detail: `Score fell ${(-change).toFixed(2)} from ${prev.points.toFixed(2)} to ${g.points.toFixed(2)}.` });
    }
    years.add(g.year);
    if (g.result === "W") wins++;
    if (g.result === "L") losses++;
    points += g.points;
    add("league-veteran", years.size, { ...event, ...achievementDetail(`${years.size} seasons played; ${eventText}`) });
    add("win-collector", wins, { ...event, ...achievementDetail(`${wins} wins; ${eventText}`) });
    add("loss-collector", losses, { ...event, ...achievementDetail(`${losses} losses; ${eventText}`) });
    add("point-collector", points, { ...event, ...achievementDetail(`${points.toFixed(2)} career points; ${eventText}`) });
    const rival = rivals.get(g.opponent) || { wins: 0, losses: 0, streak: 0 };
    if (g.result === "W") rival.wins++;
    if (g.result === "L") rival.losses++;
    rival.streak = g.result === "W" ? rival.streak + 1 : 0;
    rivals.set(g.opponent, rival);
    add("favorite-victim", rival.wins, { ...event, ...achievementDetail(`${rival.wins} wins against ${opponentRef}.`) });
    add("arch-nemesis", rival.losses, { ...event, ...achievementDetail(`${rival.losses} losses against ${opponentRef}.`) });
    add("rent-free", rival.streak, { ...event, ...achievementDetail(`${rival.streak} consecutive wins against ${opponentRef}.`) });
  });
  if (alternatingStart && games.length) recordAlternating(games[games.length - 1], alternating, alternatingStart, undefined, true);
  weeklyTotals.forEach(({ high, low, lastHigh, lastLow }, year) => {
    if (lastHigh) add("weekly-royalty", high, { year, week: lastHigh, detail: `${high} highest-scoring weeks in ${year}.` });
    if (lastLow) add("weekly-garbage-collector", low, { year, week: lastLow, detail: `${low} lowest-scoring weeks in ${year}.` });
  });
  byId.get("league-veteran")!.progress = `${years.size} ${years.size === 1 ? "season" : "seasons"} played.`;
  byId.get("win-collector")!.progress = `${wins} regular-season ${wins === 1 ? "win" : "wins"}.`;
  byId.get("loss-collector")!.progress = `${losses} regular-season ${losses === 1 ? "loss" : "losses"}.`;
  byId.get("point-collector")!.progress = `${points.toFixed(2)} regular-season points.`;
  if (completeRegularSeasons && !seasonsWithSeeds) {
    ["playoff-choke", "underdog-champion", "regular-season-royalty",
      "all-points-no-playoffs", "schedule-merchant"].forEach(id => {
      byId.get(id)!.unavailable = "Official playoff seeding cannot be verified from the completed seasons' settings and records.";
    });
  }
  return achievements;
}
