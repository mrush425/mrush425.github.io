import { Achievement } from "../Interfaces/Achievement";
import LeagueData from "../Interfaces/LeagueData";
import { BOWL_NAMES, getBowlParticipants, getBowlWeeks, getBowlWinner } from "./HelperMethods";

const EMOJIS = ["🏆", "🐅", "🍺", "🚽", "💩", "🛎️"];

export function getBowlAchievements(data: LeagueData[], userId: string): Achievement[] {
  const leagues = [...data].sort((a, b) => Number(a.season) - Number(b.season));
  return BOWL_NAMES.map((name, index) => {
    const achievement: Achievement = {
      id: name.toLowerCase().replace(/ /g, "-"),
      name,
      emoji: EMOJIS[index],
      category: "Playoffs",
      description: `Win the ${name} across your career.`,
      tiers: [1, 2, 3, 5].map((wins, tier) => ({
        label: ["Bronze", "Silver", "Gold", "Platinum"][tier],
        requirement: `Win the ${name} ${wins} ${wins === 1 ? "time" : "times"}`,
      })),
      events: [],
    };

    for (const league of leagues) {
      const year = Number(league.season);
      if (!Number.isInteger(year)) continue;

      const [firstParticipant, secondParticipant] = getBowlParticipants(name, league);
      if (!firstParticipant || !secondParticipant ||
        (firstParticipant.user_id !== userId && secondParticipant.user_id !== userId)) continue;
      const participants = [firstParticipant, secondParticipant];
      const weeks = getBowlWeeks(name, league);
      const completed = weeks.every(week => league.status === "complete" ||
        (Number(league.nflSeasonInfo?.season) > year) ||
        (league.nflSeasonInfo?.season === league.season && Number.isFinite(league.nflSeasonInfo.week) && week < league.nflSeasonInfo.week));
      if (!completed) continue;

      const scoresPresent = weeks.every(week => {
        const entries = league.matchupInfo.filter(entry => entry.week === week);
        return entries.length === 1 && participants.every(user => {
          const roster = league.rosters.find(item => item.owner_id === user.user_id);
          const scores = entries[0].matchups.filter(matchup => matchup.roster_id === roster?.roster_id);
          return !!roster && scores.length === 1 && Number.isFinite(scores[0].points);
        });
      });
      if (!scoresPresent) {
        console.warn(`Cannot calculate ${year} ${name}: completed bowl scores are missing.`);
        continue;
      }

      const [winner, loser, result] = getBowlWinner(name, league);
      if (winner?.user_id !== userId || !loser) continue;
      const wins = achievement.events.length + 1;
      const tier = [1, 2, 3, 5].reduce((best, threshold, index) => wins >= threshold ? index : best, 0);
      achievement.events.push({
        tier,
        year,
        week: weeks[weeks.length - 1],
        detail: result,
      });
    }
    return achievement;
  });
}
