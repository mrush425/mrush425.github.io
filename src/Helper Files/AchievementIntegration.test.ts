import archivedLeagueData from '../Data/Sleeper Data';
import { getMatchupAchievements } from './AchievementMatchups';
import { getLineupAchievements } from './AchievementLineups';
import { getCareerAchievements } from './AchievementCareer';
import { getBowlAchievements } from './AchievementBowls';
import { getTransactionAchievements } from './AchievementTransactions';
import { getTouchdownAchievements } from './AchievementTouchdowns';

describe('achievements with archived league data', () => {
  const userId = '473933216856666112';

  it('awards the correct Won Ugly tier for a real historical matchup', () => {
    const wonUgly = getMatchupAchievements(archivedLeagueData, userId)
      .find((achievement) => achievement.name.toLowerCase() === 'won ugly');

    expect(wonUgly).toBeDefined();
    expect(wonUgly?.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ year: 2024, week: 7, tier: 0 }),
    ]));
  });

  it('does not warn about Alex’s known byes and final playoff results', () => {
    const achievements = getLineupAchievements(archivedLeagueData, userId);
    for (const id of ['all-by-myself']) {
      const achievement = achievements.find((item) => item.id === id)!;
      expect(achievement.unavailable).toBeUndefined();
    }
    expect(achievements.find((item) => item.id === 'all-by-myself')!.events)
      .toEqual(expect.arrayContaining([expect.objectContaining({ year: 2019, week: 11 })]));
  });

  it('uses the combined score of a recorded two-week final, not just the final week', () => {
    const season = archivedLeagueData.find((league) => league.season === '2021')!;
    const alex = season.rosters.find((roster) => roster.owner_id === userId)!;
    const connar = season.rosters.find((roster) => roster.owner_id === '473932605763350528')!;
    const modified = {
      ...season,
      matchupInfo: season.matchupInfo.map((entry) => entry.week !== 16 ? entry : {
        ...entry,
        matchups: entry.matchups.map((matchup) => matchup.roster_id === alex.roster_id ? { ...matchup, points: 250 } :
          matchup.roster_id === connar.roster_id ? { ...matchup, points: 100 } : matchup),
      }),
    };
    const achievement = getLineupAchievements([modified], userId).find((item) => item.id === 'all-by-myself')!;
    expect(achievement.events).toEqual(expect.arrayContaining([expect.objectContaining({ year: 2021, week: 17 })]));
  });

  it('combines the categories with consistent tiers and no duplicate IDs', async () => {
    const achievements = [
      ...getMatchupAchievements(archivedLeagueData, userId),
      ...getLineupAchievements(archivedLeagueData, userId),
      ...getCareerAchievements(archivedLeagueData, userId),
      ...getBowlAchievements(archivedLeagueData, userId),
      ...getTransactionAchievements(archivedLeagueData, userId),
      ...await getTouchdownAchievements([], userId),
    ];

    expect(new Set(achievements.map((achievement) => achievement.id)).size)
      .toBe(achievements.length);
    for (const achievement of achievements) {
      expect([1, 4]).toContain(achievement.tiers.length);
      if (achievement.tiers.length === 4) {
        expect(achievement.tiers.map(tier => tier.label)).toEqual(['Bronze', 'Silver', 'Gold', 'Platinum']);
      }
      for (const event of achievement.events) {
        expect(event.tier).toBeGreaterThanOrEqual(0);
        expect(event.tier).toBeLessThan(achievement.tiers.length);
      }
    }
  });
});
