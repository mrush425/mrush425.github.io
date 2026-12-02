import { Achievement } from "../Interfaces/Achievement";
import LeagueData from "../Interfaces/LeagueData";
import Matchup from "../Interfaces/Matchup";
import SleeperRoster from "../Interfaces/SleeperRoster";
import { achievementDetail, trollReference } from "./AchievementDetails";

interface Game {
  week: number;
  first: Matchup;
  second: Matchup;
}

interface Standing {
  rosterId: number;
  wins: number;
  pointsFor: number;
}

const tiers = (requirements: string[]) =>
  requirements.map((requirement, index) => ({
    label: (requirements.length === 1 ? ["Unlocked"] :
      ["Bronze", "Silver", "Gold", "Platinum"])[index] || `Tier ${index + 1}`,
    requirement,
  }));

function getCompletedGames(league: LeagueData): Game[] {
  const playoffStart = Number(league.settings?.playoff_week_start);
  const lastLeagueWeek = Number.isFinite(playoffStart) && playoffStart > 0
    ? playoffStart + 2
    : Infinity;
  const sameSeason = String(league.nflSeasonInfo?.season) === String(league.season);
  const currentWeek = Number(league.nflSeasonInfo?.week);
  const weeks = Array.isArray(league.matchupInfo) ? league.matchupInfo : [];
  const games: Game[] = [];

  weeks.forEach((weekInfo) => {
    const week = Number(weekInfo.week);
    if (!Number.isFinite(week) || week <= 0 || week > lastLeagueWeek) return;
    if (sameSeason && Number.isFinite(currentWeek) && week >= currentWeek) return;
    const byMatchup = new Map<number, Matchup[]>();
    (weekInfo.matchups || []).forEach((matchup) => {
      if (matchup.matchup_id === null || matchup.matchup_id === undefined) return;
      const group = byMatchup.get(matchup.matchup_id) || [];
      group.push(matchup);
      byMatchup.set(matchup.matchup_id, group);
    });

    byMatchup.forEach((participants) => {
      if (participants.length !== 2) return;
      const [first, second] = participants;
      if (first.roster_id === second.roster_id) return;
      if (!Number.isFinite(first.points) || !Number.isFinite(second.points)) return;
      games.push({ week, first, second });
    });
  });

  return games.sort((a, b) => a.week - b.week);
}

function scoreOf(game: Game, rosterId: number): number {
  return game.first.roster_id === rosterId ? game.first.points : game.second.points;
}

function opponentOf(game: Game, rosterId: number): Matchup {
  return game.first.roster_id === rosterId ? game.second : game.first;
}

function displayScore(score: number): string {
  return String(Number(score.toFixed(2)));
}

export function getMatchupAchievements(data: LeagueData[], userId: string): Achievement[] {
  const achievements: Achievement[] = [
    {
      id: "team-score",
      name: "Scoreboard Melter",
      emoji: "📈",
      category: "Weekly Score",
      description: "Score more than the weekly point thresholds.",
      tiers: tiers([">160 points", ">170 points", ">180 points", ">200 points"]),
      events: [],
    },
    {
      id: "under-50",
      name: "Dumpster Fire",
      emoji: "🫠",
      category: "Weekly Score",
      description: "Score below the weekly point thresholds.",
      tiers: tiers(["<65 points", "<60 points", "<55 points", "<50 points"]),
      events: [],
    },
    {
      id: "low-score-win",
      name: "Won Ugly",
      emoji: "😬",
      category: "Weekly Score",
      description: "Win despite a low team score.",
      tiers: tiers(["Win with <75 points", "Win with <70 points", "Win with <65 points", "Win with <60 points"]),
      events: [],
    },
    {
      id: "high-score-loss",
      name: "Fantasy Is Cruel",
      emoji: "💸",
      category: "Weekly Score",
      description: "Lose despite scoring well.",
      tiers: tiers(["Lose with >130 points", "Lose with >140 points", "Lose with >145 points", "Lose with >150 points"]),
      events: [],
    },
    {
      id: "close-win",
      name: "By a Whisker",
      emoji: "😅",
      category: "Matchup",
      description: "Win by less than the listed margin.",
      tiers: tiers(["Win by <0.5 points", "Win by <0.3 points", "Win by <0.2 points", "Win by <0.1 points"]),
      events: [],
    },
    {
      id: "close-loss",
      name: "One Yard Short",
      emoji: "💔",
      category: "Matchup",
      description: "Lose by less than the listed margin.",
      tiers: tiers(["Lose by <0.5 points", "Lose by <0.3 points", "Lose by <0.2 points", "Lose by <0.1 points"]),
      events: [],
    },
    {
      id: "demolition-crew",
      name: "Demolition Crew",
      emoji: "💥",
      category: "Matchup",
      description: "Win by a commanding margin.",
      tiers: tiers(["Win by >60 points", "Win by >70 points", "Win by >80 points", "Win by >100 points"]),
      events: [],
    },
    {
      id: "flattened",
      name: "Flattened",
      emoji: "🧱",
      category: "Matchup",
      description: "Lose by a commanding margin.",
      tiers: tiers(["Lose by >60 points", "Lose by >70 points", "Lose by >80 points", "Lose by >100 points"]),
      events: [],
    },
    {
      id: "king-of-the-hill",
      name: "King of the Hill",
      emoji: "👑",
      category: "Weekly Score",
      description: "Post the highest score in the league that week.",
      tiers: tiers(["Highest weekly score"]),
      events: [],
    },
    {
      id: "bottom-of-the-barrel",
      name: "Bottom of the Barrel",
      emoji: "🪣",
      category: "Weekly Score",
      description: "Post the lowest score in the league that week.",
      tiers: tiers(["Lowest weekly score"]),
      events: [],
    },
    {
      id: "wrong-place-wrong-time",
      name: "Wrong Place, Wrong Time",
      emoji: "🫣",
      category: "Matchup",
      description: "Be the second-highest scorer and lose to the highest scorer.",
      tiers: tiers(["Second-highest score loses to the highest"]),
      events: [],
    },
    {
      id: "right-place-right-time",
      name: "Right Place, Right Time",
      emoji: "🍀",
      category: "Matchup",
      description: "Be the second-lowest scorer and beat the lowest scorer.",
      tiers: tiers(["Second-lowest score beats the lowest"]),
      events: [],
    },
    {
      id: "shootout",
      name: "Shootout",
      emoji: "🎆",
      category: "Matchup",
      description: "Both teams clear a high-scoring threshold.",
      tiers: tiers(["Both score >130", "Both score >140", "Both score >150", "Both score >160"]),
      events: [],
    },
    {
      id: "pillow-fight",
      name: "Pillow Fight",
      emoji: "🛏️",
      category: "Matchup",
      description: "Both teams stay below a low-scoring threshold.",
      tiers: tiers(["Both score <90", "Both score <80", "Both score <75", "Both score <70"]),
      events: [],
    },
    {
      id: "exact-tie",
      name: "Dead Even",
      emoji: "🤝",
      category: "Matchup",
      description: "Finish a matchup with an exact score tie.",
      tiers: tiers(["Exact score tie"]),
      events: [],
    },
    {
      id: "giant-killer",
      name: "Giant Killer",
      emoji: "🗡️",
      category: "Matchup",
      description: "A bottom-half team beats the first-place team, based on standings before the week.",
      tiers: tiers(["Bottom-half team beats first place"]),
      events: [],
    },
    {
      id: "defend-the-throne",
      name: "Defend the Throne",
      emoji: "🏆",
      category: "Matchup",
      description: "The first-place team beats the second-place team, based on standings before the week.",
      tiers: tiers(["First place beats second place"]),
      events: [],
    },
    {
      id: "revenge-tour",
      name: "Revenge Tour",
      emoji: "🔁",
      category: "Matchup",
      description: "Beat an opponent who beat you earlier in the same season.",
      tiers: tiers(["Beat a previous season opponent"]),
      events: [],
    },
    {
      id: "season-sweep",
      name: "Season Sweep",
      emoji: "🧹",
      category: "Season",
      description: "Win every regular-season meeting against an opponent.",
      tiers: tiers(["Win every regular-season meeting (at least two)"]),
      events: [],
    },
    {
      id: "punching-bag",
      name: "Punching Bag",
      emoji: "🥊",
      category: "Season",
      description: "Lose at least twice to an opponent in a season without beating them.",
      tiers: tiers(["Lose twice to an opponent without a win"]),
      events: [],
    },
    {
      id: "nice",
      name: "Nice",
      emoji: "😎",
      category: "Weekly Score",
      description: "Score exactly 69 points.",
      tiers: tiers(["Score exactly 69"]),
      events: [],
    },
  ];

  const addEvent = (id: string, tier: number, year: number, week: number, detail: string) => {
    const achievement = achievements.find((item) => item.id === id);
    if (achievement) achievement.events.push({ tier, year, week, ...achievementDetail(detail) });
  };
  const thresholdTier = (value: number, thresholds: number[], passes: (value: number, threshold: number) => boolean) => {
    let result = -1;
    thresholds.forEach((threshold, index) => {
      if (passes(value, threshold)) result = index;
    });
    return result;
  };

  let standingsEvaluated = false;
  let standingsMissing = false;
  let sweepEvaluated = false;
  let sweepMissing = false;
  let bagEvaluated = false;
  let bagMissing = false;

  data.forEach((league) => {
    const roster = league.rosters?.find((item) => item.owner_id === userId);
    if (!roster) return;
    const rosterById = new Map<number, SleeperRoster>(
      (league.rosters || []).map((item) => [item.roster_id, item] as [number, SleeperRoster])
    );
    const userRosterId = roster.roster_id;
    const nameFor = (rosterId: number) => {
      const other = rosterById.get(rosterId);
      const user = league.users?.find((item) => item.user_id === other?.owner_id);
      const label = user?.metadata?.team_name || user?.display_name || `Roster ${rosterId}`;
      return other?.owner_id ? trollReference(other.owner_id, label) : label;
    };
    const games = getCompletedGames(league);
    const year = Number.parseInt(String(league.season), 10);
    const seasonYear = Number.isFinite(year) ? year : 0;
    const userGames = games.filter(
      (game) => game.first.roster_id === userRosterId || game.second.roster_id === userRosterId
    );
    const regularGames = games.filter(
      (game) => game.week < Number(league.settings?.playoff_week_start)
    );

    userGames.forEach((game) => {
      const ownScore = scoreOf(game, userRosterId);
      const opponent = opponentOf(game, userRosterId);
      const opponentName = nameFor(opponent.roster_id);
      const margin = Math.round(Math.abs(ownScore - opponent.points) * 100) / 100;
      const result = ownScore > opponent.points ? "win" : ownScore < opponent.points ? "loss" : "tie";
      const detail = `Score ${displayScore(ownScore)} vs ${opponentName} (${displayScore(opponent.points)})`;
      const addPassingEvent = (
        id: string,
        thresholds: number[],
        passes: (value: number, threshold: number) => boolean,
        evidence = detail
      ) => {
        const tier = thresholdTier(ownScore, thresholds, passes);
        if (tier >= 0) addEvent(id, tier, seasonYear, game.week, evidence);
      };

      addPassingEvent("team-score", [160, 170, 180, 200], (score, limit) => score > limit);
      addPassingEvent("under-50", [65, 60, 55, 50], (score, limit) => score < limit);
      if (result === "win") {
        addPassingEvent("low-score-win", [75, 70, 65, 60], (score, limit) => score < limit);
        const tier = thresholdTier(margin, [0.5, 0.3, 0.2, 0.1], (value, limit) => value < limit);
        if (tier >= 0) addEvent("close-win", tier, seasonYear, game.week, `Won by ${displayScore(margin)} vs ${opponentName} (${displayScore(opponent.points)})`);
        const demolition = thresholdTier(margin, [60, 70, 80, 100], (value, limit) => value > limit);
        if (demolition >= 0) addEvent("demolition-crew", demolition, seasonYear, game.week, `Won by ${displayScore(margin)} vs ${opponentName} (${displayScore(opponent.points)})`);
      } else if (result === "loss") {
        addPassingEvent("high-score-loss", [130, 140, 145, 150], (score, limit) => score > limit);
        const tier = thresholdTier(margin, [0.5, 0.3, 0.2, 0.1], (value, limit) => value < limit);
        if (tier >= 0) addEvent("close-loss", tier, seasonYear, game.week, `Lost by ${displayScore(margin)} to ${opponentName} (${displayScore(opponent.points)})`);
        const flattened = thresholdTier(margin, [60, 70, 80, 100], (value, limit) => value > limit);
        if (flattened >= 0) addEvent("flattened", flattened, seasonYear, game.week, `Lost by ${displayScore(margin)} to ${opponentName} (${displayScore(opponent.points)})`);
      } else {
        addEvent("exact-tie", 0, seasonYear, game.week, `Tied ${displayScore(ownScore)} with ${opponentName}`);
      }

      const bothHigh = thresholdTier(Math.min(ownScore, opponent.points), [130, 140, 150, 160], (value, limit) => value > limit);
      if (bothHigh >= 0) addEvent("shootout", bothHigh, seasonYear, game.week, `${displayScore(ownScore)} vs ${opponentName} (${displayScore(opponent.points)})`);
      const bothLow = thresholdTier(Math.max(ownScore, opponent.points), [90, 80, 75, 70], (value, limit) => value < limit);
      if (bothLow >= 0) addEvent("pillow-fight", bothLow, seasonYear, game.week, `${displayScore(ownScore)} vs ${opponentName} (${displayScore(opponent.points)})`);
      if (ownScore === 69) addEvent("nice", 0, seasonYear, game.week, detail);

      const priorMeetings = userGames.filter(
        (prior) => prior.week < game.week && opponentOf(prior, userRosterId).roster_id === opponent.roster_id
      );
      if (result === "win" && priorMeetings.some((prior) => scoreOf(prior, userRosterId) < opponentOf(prior, userRosterId).points)) {
        addEvent("revenge-tour", 0, seasonYear, game.week, `Beat ${opponentName} (${displayScore(ownScore)}–${displayScore(opponent.points)}) after an earlier loss`);
      }

      const standings = standingsBeforeWeek(league, games, game.week);
      if (!standings) standingsMissing = true;
      else standingsEvaluated = true;
      if (standings && result === "win") {
        const ownStanding = standings.find((item) => item.rosterId === userRosterId);
        const opponentStanding = standings.find((item) => item.rosterId === opponent.roster_id);
        if (ownStanding && opponentStanding) {
          const ownAhead = standings.filter((item) => compareStanding(item, ownStanding) < 0).length;
          const opponentAhead = standings.filter((item) => compareStanding(item, opponentStanding) < 0).length;
          const ownTies = standings.filter((item) => compareStanding(item, ownStanding) === 0).length;
          const opponentTies = standings.filter((item) => compareStanding(item, opponentStanding) === 0).length;
          if (ownAhead >= Math.ceil(standings.length / 2) && opponentAhead === 0 && opponentTies === 1) {
            addEvent("giant-killer", 0, seasonYear, game.week, `Bottom-half team beat first-place ${opponentName} (${displayScore(ownScore)}–${displayScore(opponent.points)})`);
          }
          if (ownAhead === 0 && ownTies === 1 && opponentAhead === 1 && opponentTies === 1) {
            addEvent("defend-the-throne", 0, seasonYear, game.week, `First place beat second-place ${opponentName} (${displayScore(ownScore)}–${displayScore(opponent.points)})`);
          }
        }
      }
    });

    Array.from(new Set(games.map((game) => game.week))).forEach((week) => {
      const weekGames = games.filter((candidate) => candidate.week === week);
      const weekScores = weekGames.flatMap((candidate) => [
        { rosterId: candidate.first.roster_id, points: candidate.first.points },
        { rosterId: candidate.second.roster_id, points: candidate.second.points },
      ]);
      if (new Set(weekScores.map((item) => item.rosterId)).size !== weekScores.length) return;

      const unmatchedTeams = (league.rosters || []).filter(
        (item) => !weekScores.some((score) => score.rosterId === item.roster_id)
      );
      if (unmatchedTeams.length) return;
      const ordered = weekScores.slice().sort((a, b) => b.points - a.points);
      const selectedScore = ordered.find((item) => item.rosterId === userRosterId);
      if (!selectedScore) return;

      if (selectedScore.points === ordered[0].points) {
        addEvent("king-of-the-hill", 0, seasonYear, week, `League-high ${displayScore(selectedScore.points)} points`);
      }
      if (selectedScore.points === ordered[ordered.length - 1].points) {
        addEvent("bottom-of-the-barrel", 0, seasonYear, week, `League-low ${displayScore(selectedScore.points)} points`);
      }
      if (ordered.length >= 2 && new Set(ordered.map((item) => item.points)).size === ordered.length) {
        const ownIndex = ordered.findIndex((item) => item.rosterId === userRosterId);
        if (ownIndex === 1) {
          const leaderGame = weekGames.find(
            (candidate) => candidate.first.roster_id === ordered[0].rosterId || candidate.second.roster_id === ordered[0].rosterId
          );
          if (leaderGame && opponentOf(leaderGame, ordered[0].rosterId).roster_id === userRosterId) {
            addEvent("wrong-place-wrong-time", 0, seasonYear, week, `Second-highest ${displayScore(selectedScore.points)}; lost to top scorer ${displayScore(ordered[0].points)}`);
          }
        }
        if (ownIndex === ordered.length - 2) {
          const lowestGame = weekGames.find(
            (candidate) => candidate.first.roster_id === ordered[ordered.length - 1].rosterId || candidate.second.roster_id === ordered[ordered.length - 1].rosterId
          );
          if (lowestGame && opponentOf(lowestGame, ordered[ordered.length - 1].rosterId).roster_id === userRosterId) {
            addEvent("right-place-right-time", 0, seasonYear, week, `Second-lowest ${displayScore(selectedScore.points)}; beat lowest scorer ${displayScore(ordered[ordered.length - 1].points)}`);
          }
        }
      }
    });

    const isRegularSeasonComplete =
      String(league.nflSeasonInfo?.season) !== String(league.season) ||
      league.nflSeasonInfo?.season_type === "post" ||
      Number(league.nflSeasonInfo?.week) >= Number(league.settings?.playoff_week_start);
    if (!isRegularSeasonComplete || !hasCompleteRegularSeasonData(league, games)) {
      sweepMissing = true;
    } else {
      sweepEvaluated = true;
      const meetingsByOpponent = new Map<number, Game[]>();
      regularGames.forEach((game) => {
        if (game.first.roster_id !== userRosterId && game.second.roster_id !== userRosterId) return;
        const opponentId = opponentOf(game, userRosterId).roster_id;
        const meetings = meetingsByOpponent.get(opponentId) || [];
        meetings.push(game);
        meetingsByOpponent.set(opponentId, meetings);
      });
      meetingsByOpponent.forEach((meetings, opponentId) => {
        if (meetings.length < 2 || !meetings.every((game) => scoreOf(game, userRosterId) > opponentOf(game, userRosterId).points)) return;
        const finalMeeting = meetings[meetings.length - 1];
        addEvent(
          "season-sweep",
          0,
          seasonYear,
          finalMeeting.week,
          `Swept ${nameFor(opponentId)}; final score ${displayScore(scoreOf(finalMeeting, userRosterId))}–${displayScore(opponentOf(finalMeeting, userRosterId).points)}`
        );
      });
    }

    const lastWeek = Number(league.settings?.playoff_week_start) + 2;
    const seasonComplete = String(league.nflSeasonInfo?.season) !== String(league.season) ||
      league.nflSeasonInfo?.season_type === "post" ||
      Number(league.nflSeasonInfo?.week) > lastWeek;
    if (!seasonComplete || !hasCompleteSeasonData(league, games, lastWeek)) {
      bagMissing = true;
    } else {
      bagEvaluated = true;
      const meetingsByOpponent = new Map<number, Game[]>();
      userGames.forEach((game) => {
        const opponentId = opponentOf(game, userRosterId).roster_id;
        const meetings = meetingsByOpponent.get(opponentId) || [];
        meetings.push(game);
        meetingsByOpponent.set(opponentId, meetings);
      });
      meetingsByOpponent.forEach((meetings, opponentId) => {
        const losses = meetings.filter((game) => scoreOf(game, userRosterId) < opponentOf(game, userRosterId).points);
        if (losses.length < 2 || meetings.some((game) => scoreOf(game, userRosterId) > opponentOf(game, userRosterId).points)) return;
        const finalLoss = losses[losses.length - 1];
        addEvent("punching-bag", 0, seasonYear, finalLoss.week,
          `Lost ${losses.length} times to ${nameFor(opponentId)} without a win; last score ${displayScore(scoreOf(finalLoss, userRosterId))}–${displayScore(opponentOf(finalLoss, userRosterId).points)}`);
      });
    }
  });

  const unavailableWhenUnevaluated = (ids: string[], missing: boolean, evaluated: boolean, reason: string) => {
    if (!missing || evaluated) return;
    achievements.filter((item) => ids.includes(item.id) && item.events.length === 0)
      .forEach((item) => { item.unavailable = reason; });
  };
  unavailableWhenUnevaluated(["giant-killer", "defend-the-throne"], standingsMissing, standingsEvaluated,
    "Standings cannot be reconstructed from complete prior matchup data.");
  unavailableWhenUnevaluated(["season-sweep"], sweepMissing, sweepEvaluated,
    "Complete regular-season matchup data is unavailable.");
  unavailableWhenUnevaluated(["punching-bag"], bagMissing, bagEvaluated,
    "Complete season matchup data is unavailable.");

  return achievements;
}

function compareStanding(a: Standing, b: Standing): number {
  return b.wins - a.wins || b.pointsFor - a.pointsFor;
}

function standingsBeforeWeek(league: LeagueData, games: Game[], week: number): Standing[] | undefined {
  const startWeek = Number(league.settings?.start_week) || 1;
  const playoffStart = Number(league.settings?.playoff_week_start);
  if (!Number.isFinite(playoffStart) || playoffStart <= startWeek) return undefined;
  const standingsWeek = Math.min(week, playoffStart);
  const infos = new Map((league.matchupInfo || []).map((info) => [Number(info.week), info] as [number, typeof info]));
  for (let priorWeek = startWeek; priorWeek < standingsWeek; priorWeek += 1) {
    const info = infos.get(priorWeek);
    if (!info) return undefined;
    const playedRosters = new Set(
      games
        .filter((game) => game.week === priorWeek)
        .flatMap((game) => [game.first.roster_id, game.second.roster_id])
    );
    const missingRosters = (league.rosters || []).filter((roster) => !playedRosters.has(roster.roster_id));
    if (missingRosters.length) return undefined;
  }

  const standings = (league.rosters || []).map((roster) => ({
    rosterId: roster.roster_id,
    wins: 0,
    pointsFor: 0,
  }));
  games.filter((game) => game.week < standingsWeek).forEach((game) => {
    const first = standings.find((item) => item.rosterId === game.first.roster_id);
    const second = standings.find((item) => item.rosterId === game.second.roster_id);
    if (!first || !second) return;
    first.pointsFor += game.first.points;
    second.pointsFor += game.second.points;
    if (game.first.points > game.second.points) first.wins += 1;
    else if (game.second.points > game.first.points) second.wins += 1;
  });
  return standings.sort(compareStanding);
}

function hasCompleteSeasonData(league: LeagueData, games: Game[], lastWeek: number): boolean {
  if (!Number.isInteger(lastWeek) || lastWeek < 3) return false;
  const startWeek = Number(league.settings?.start_week) || 1;
  const rosters = league.rosters || [];
  if (rosters.length === 0) return false;
  for (let week = startWeek; week <= lastWeek; week += 1) {
    const info = (league.matchupInfo || []).find((item) => Number(item.week) === week);
    if (!info || !Array.isArray(info.matchups)) return false;
    const played = new Set(games.filter((game) => game.week === week)
      .flatMap((game) => [game.first.roster_id, game.second.roster_id]));
    for (const roster of rosters) {
      const entries = info.matchups.filter((item) => item.roster_id === roster.roster_id);
      if (entries.length !== 1 || !Number.isFinite(entries[0].points)) return false;
      if (!played.has(roster.roster_id) &&
          (week < Number(league.settings?.playoff_week_start) || entries[0].matchup_id != null)) return false;
    }
  }
  return true;
}

function hasCompleteRegularSeasonData(league: LeagueData, games: Game[]): boolean {
  const playoffStart = Number(league.settings?.playoff_week_start);
  if (!Number.isFinite(playoffStart) || playoffStart <= 1) return false;
  const startWeek = Number(league.settings?.start_week) || 1;
  const weeks = new Set((league.matchupInfo || []).map((info) => Number(info.week)));
  for (let week = startWeek; week < playoffStart; week += 1) {
    if (!weeks.has(week)) return false;
    const playedRosters = new Set(
      games
        .filter((game) => game.week === week)
        .flatMap((game) => [game.first.roster_id, game.second.roster_id])
    );
    if ((league.rosters || []).some((roster) => !playedRosters.has(roster.roster_id))) return false;
  }
  return true;
}
