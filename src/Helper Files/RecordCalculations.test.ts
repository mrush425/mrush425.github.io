import archivedLeagueData from '../Data/Sleeper Data';
import LeagueData from '../Interfaces/LeagueData';
import Matchup from '../Interfaces/Matchup';
import {
    analyzeScheduleRecords,
    getAverageLeagueRecordAtSchedule,
    getAverageRecordAgainstLeague,
} from './RecordCalculations';

test('schedule averages include the diagonal record represented in the totals', () => {
    const source = archivedLeagueData[0];
    const users = source.users.slice(0, 4);
    const rosters = source.rosters.slice(0, 4).map((roster, index) => ({
        ...roster,
        roster_id: index + 1,
        owner_id: users[index].user_id,
        settings: {
            ...roster.settings,
            wins: index === 0 ? 1 : 0,
            losses: index === 0 ? 0 : 1,
            ties: 0,
        },
    }));
    const matchup = (
        rosterId: number,
        matchupId: number,
        points: number
    ): Matchup => ({
        players_points: {},
        starters_points: [],
        starters: [],
        matchup_id: matchupId,
        custom_points: null,
        roster_id: rosterId,
        players: [],
        points,
    });
    const data = {
        ...source,
        settings: { ...source.settings, playoff_week_start: 2 },
        nflSeasonInfo: { ...source.nflSeasonInfo, season: '2026' },
        users,
        rosters,
        matchupInfo: [{
            week: 1,
            matchups: [
                matchup(1, 1, 10),
                matchup(2, 1, 9),
                matchup(3, 2, 12),
                matchup(4, 2, 11),
            ],
        }],
    } as LeagueData;

    expect(getAverageRecordAgainstLeague(users[0], data)).toEqual([1, 1, 0]);
    expect(getAverageLeagueRecordAtSchedule(users[0], data)).toEqual([1, 0, 0]);
});

test('schedule analysis compares actual, average, best, and worst schedule outcomes', () => {
    const source = archivedLeagueData[0];
    const users = source.users.slice(0, 4);
    const rosters = source.rosters.slice(0, 4).map((roster, index) => ({
        ...roster,
        roster_id: index + 1,
        owner_id: users[index].user_id,
        settings: {
            ...roster.settings,
            wins: index === 0 ? 1 : 0,
            losses: index === 0 ? 1 : 2,
            ties: 0,
        },
    }));
    const matchup = (rosterId: number, matchupId: number, points: number): Matchup => ({
        players_points: {},
        starters_points: [],
        starters: [],
        matchup_id: matchupId,
        custom_points: null,
        roster_id: rosterId,
        players: [],
        points,
    });
    const data = {
        ...source,
        settings: { ...source.settings, playoff_week_start: 3 },
        nflSeasonInfo: { ...source.nflSeasonInfo, season: '2026' },
        users,
        rosters,
        matchupInfo: [
            { week: 1, matchups: [matchup(1, 1, 100), matchup(2, 1, 90), matchup(3, 2, 110), matchup(4, 2, 85)] },
            { week: 2, matchups: [matchup(1, 1, 50), matchup(2, 1, 60), matchup(3, 2, 70), matchup(4, 2, 40)] },
        ],
    } as LeagueData;

    const analysis = analyzeScheduleRecords(users[0], data);

    expect(analysis?.actual.record).toEqual({ wins: 1, losses: 1, ties: 0 });
    expect(analysis?.average).toEqual({ wins: 1, losses: 1, ties: 0 });
    expect(analysis?.againstEveryone).toEqual({ wins: 4, losses: 4, ties: 0 });
    expect(analysis?.best.schedule.user_id).toBe(users[2].user_id);
    expect(analysis?.best.record).toEqual({ wins: 2, losses: 0, ties: 0 });
    expect(analysis?.worst.schedule.user_id).toBe(users[3].user_id);
    expect(analysis?.worst.record).toEqual({ wins: 0, losses: 2, ties: 0 });
});
