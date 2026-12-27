import LeagueData from "../Interfaces/LeagueData";
import SleeperUser from "../Interfaces/SleeperUser";
import { findRosterByUserId, getUserSeasonPlace, isByeWeekForUser, getPlayoffStartWeek, isPlayoffWeek, isCurrentActiveWeek } from "./HelperMethods";

export const calculateScheduleRecord = (team: SleeperUser, schedule: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let wins: number = 0;
    let losses: number = 0;
    let ties: number = 0;

    if (!data.matchupInfo) {
        return [0, 0, 0]; // or handle it differently based on your use case
    }

    if (team.user_id === schedule.user_id) {
        const roster = findRosterByUserId(team.user_id, data.rosters);
        if (roster) {
            wins = roster.settings.wins;
            losses = roster.settings.losses;
            ties = roster.settings.ties;
        }
    }
    else {
        // Find the matchupInfo for the current team and schedule
        let teamRosterId = findRosterByUserId(team.user_id, data.rosters)?.roster_id;
        let scheduleRosterId = findRosterByUserId(schedule.user_id, data.rosters)?.roster_id;

        let relevantMatchups;
        if (data.nflSeasonInfo.season === data.season && data.nflSeasonInfo.season_type!=="post") {
            relevantMatchups = data.matchupInfo.filter(
                (matchup) =>
                    !isCurrentActiveWeek(data, matchup.week) &&
                    matchup.week < data.nflSeasonInfo.week &&
                    matchup.week < data.settings.playoff_week_start
                    //matchup.matchups.some((m) => m.roster_id === teamRosterId) &&
                    //matchup.matchups.some((m) => m.roster_id === scheduleRosterId)
                    //^Pretty sure this can be deleted but saving just in case.
            );
        }
        else {
            relevantMatchups = data.matchupInfo.filter(
                (matchup) =>
                    !isCurrentActiveWeek(data, matchup.week) &&
                    matchup.week < data.settings.playoff_week_start 
                    // matchup.matchups.some((m) => m.roster_id === teamRosterId) &&
                    // matchup.matchups.some((m) => m.roster_id === scheduleRosterId)
                    //^Pretty sure this can be deleted but saving just in case.
            );
        }
        relevantMatchups.forEach((matchup) => {

            const teamMatchup = matchup.matchups.find((m) => m.roster_id === teamRosterId);
            const scheduleMatchup = matchup.matchups.find((m) => m.roster_id === scheduleRosterId);
            const oppMatchup = matchup.matchups.find((m) => m.matchup_id === scheduleMatchup?.matchup_id && m.roster_id !== scheduleMatchup?.roster_id);
            if (teamMatchup && scheduleMatchup) {
                if (scheduleMatchup.matchup_id === teamMatchup.matchup_id) {
                    // If schedule's opponent is the same as teamMatchup, compare directly to schedule
                    wins += teamMatchup.points > scheduleMatchup.points ? 1 : 0;
                    losses += teamMatchup.points < scheduleMatchup.points ? 1 : 0;
                    ties += teamMatchup.points === scheduleMatchup.points ? 1 : 0;
                } else {
                    // Otherwise, compare teamMatchup to schedule's opponent
                    if (oppMatchup) {
                        wins += teamMatchup.points > oppMatchup.points ? 1 : 0;
                        losses += teamMatchup.points < oppMatchup.points ? 1 : 0;
                        ties += teamMatchup.points === oppMatchup.points ? 1 : 0;
                    }
                }
            }
        });
    }

    return [wins, losses, ties];

}

export interface ScheduleRecordOutcome {
    schedule: SleeperUser;
    record: { wins: number; losses: number; ties: number };
}

export interface ScheduleRecordAnalysis {
    actual: ScheduleRecordOutcome;
    average: { wins: number; losses: number; ties: number };
    againstEveryone: { wins: number; losses: number; ties: number };
    best: ScheduleRecordOutcome;
    worst: ScheduleRecordOutcome;
}

export const analyzeScheduleRecords = (user: SleeperUser, data: LeagueData): ScheduleRecordAnalysis | undefined => {
    if (data.users.length === 0) return undefined;

    const outcomes: ScheduleRecordOutcome[] = data.users.map((schedule) => {
        const [wins, losses, ties] = calculateScheduleRecord(user, schedule, data);
        return { schedule, record: { wins, losses, ties } };
    });
    const actual = outcomes.find((outcome) => outcome.schedule.user_id === user.user_id);
    if (!actual) return undefined;

    const compare = (first: ScheduleRecordOutcome, second: ScheduleRecordOutcome) =>
        first.record.wins + first.record.ties / 2 -
        (second.record.wins + second.record.ties / 2);
    const best = outcomes.reduce((current, outcome) => compare(outcome, current) > 0 ? outcome : current);
    const worst = outcomes.reduce((current, outcome) => compare(outcome, current) < 0 ? outcome : current);
    const againstEveryone = outcomes.reduce(
        (total, outcome) => ({
            wins: total.wins + outcome.record.wins,
            losses: total.losses + outcome.record.losses,
            ties: total.ties + outcome.record.ties,
        }),
        { wins: 0, losses: 0, ties: 0 }
    );
    const average = {
        wins: againstEveryone.wins / outcomes.length,
        losses: againstEveryone.losses / outcomes.length,
        ties: againstEveryone.ties / outcomes.length,
    };

    return { actual, average, againstEveryone, best, worst };
};

export const calculateRecordAsOfWeek = (
  team: SleeperUser,
  asOfWeek: number,
  data: LeagueData
): [wins: number, losses: number, ties: number] => {
  let wins = 0;
  let losses = 0;
  let ties = 0;

  if (!data.matchupInfo) return [0, 0, 0];

  const teamRosterId = findRosterByUserId(team.user_id, data.rosters)?.roster_id;
  if (!teamRosterId) return [0, 0, 0];

  const latestWeekAllowed =
    data.nflSeasonInfo.season === data.season
      ? Math.min(asOfWeek, data.nflSeasonInfo.week - 1) // only completed weeks
      : asOfWeek;

  const relevantMatchups = data.matchupInfo.filter(
    (matchup) =>
      matchup.week <= latestWeekAllowed &&               // <= for "after week N"
      !isCurrentActiveWeek(data, matchup.week) &&
      matchup.week < data.settings.playoff_week_start && // regular season only
      matchup.matchups.some((m) => m.roster_id === teamRosterId)
  );

  relevantMatchups.forEach((matchup) => {
    const teamMatchup = matchup.matchups.find((m) => m.roster_id === teamRosterId);
    if (!teamMatchup) return;

    // opponent = same matchup_id, different roster_id
    const oppMatchup = matchup.matchups.find(
      (m) => m.matchup_id === teamMatchup.matchup_id && m.roster_id !== teamRosterId
    );
    if (!oppMatchup) return;

    wins += teamMatchup.points > oppMatchup.points ? 1 : 0;
    losses += teamMatchup.points < oppMatchup.points ? 1 : 0;
    ties += teamMatchup.points === oppMatchup.points ? 1 : 0;
  });

  return [wins, losses, ties];
};


export const getLeagueRecordAtSchedule = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let winsSum = 0;
    let lossesSum = 0;
    let tiesSum = 0;

    for (let index = 0; index < data.users.length; index++) {
        const [wins, losses, ties] = calculateScheduleRecord(data.users[index], user, data);

        winsSum += wins;
        lossesSum += losses;
        tiesSum += ties;
    }

    return [winsSum, lossesSum, tiesSum];
};

export const getAverageLeagueRecordAtSchedule = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let winsSum = 0;
    let lossesSum = 0;
    let tiesSum = 0;

    [winsSum, lossesSum, tiesSum] = getLeagueRecordAtSchedule(user, data);

    // Calculate the average based on the number of users (excluding the sum column)
    const usersCount = data.users.length;
    return [
        Math.round(winsSum / usersCount),
        Math.round(lossesSum / usersCount),
        Math.round(tiesSum / usersCount),
    ];
};

export const getRecordAgainstLeague = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let winsSum = 0;
    let lossesSum = 0;
    let tiesSum = 0;

    for (let index = 0; index < data.users.length; index++) {
        const record = calculateScheduleRecord(user, data.users[index], data);
        const [wins, losses, ties] = record;

        winsSum += wins;
        lossesSum += losses;
        tiesSum += ties;
    }

    return [winsSum, lossesSum, tiesSum];
};

export const getAverageRecordAgainstLeague = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let winsSum = 0;
    let lossesSum = 0;
    let tiesSum = 0;

    [winsSum, lossesSum, tiesSum] = getRecordAgainstLeague(user, data);

    // Calculate the average based on the number of users (excluding the sum column)
    const usersCount = data.users.length;
    return [
        Math.round(winsSum / usersCount),
        Math.round(lossesSum / usersCount),
        Math.round(tiesSum / usersCount),
    ];
};

export const getRecordWinPercentage = (wins: number, losses: number, ties: number): string => {
    const winPercentage: string = ((wins * 100) / (wins + losses + ties)).toFixed(2) + "%";
    return winPercentage;
};

export const getRecordInTop50 = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let wins = 0;
    let losses = 0;
    let ties = 0;

    //loop over each matcupInfo object from data.matchupInfo
    data.matchupInfo.forEach((matchupInfo) => {
        if (!isCurrentActiveWeek(data, matchupInfo.week) && (
            (data.nflSeasonInfo.season === data.season && matchupInfo.week < data.nflSeasonInfo.week && matchupInfo.week < data.settings.playoff_week_start ) ||
            ((data.nflSeasonInfo.season !== data.season || data.nflSeasonInfo.season_type==="post") && matchupInfo.week < data.settings.playoff_week_start))){
                const sortedMatchups = matchupInfo.matchups.sort((a, b) => b.points - a.points);
                const userIndex = sortedMatchups.findIndex(
                    (matchup) => matchup.roster_id === data.rosters.find((roster) => roster.owner_id === user.user_id)?.roster_id
                );
                // Add 1 to wins, losses, or ties based on the user's position in the sorted array
                if (userIndex !== -1) {
                    userIndex < sortedMatchups.length / 2 ? wins++ : losses++;
                } else {
                    ties++;
                }
            }
    });
    return [wins, losses, ties];
};

export const recordAgainstWinningTeams = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let winsSum = 0;
    let lossesSum = 0;
    let tiesSum = 0;

    if (!data.matchupInfo || !data.rosters) {
        return [0, 0, 0];
    }

    // 1. Identify User IDs belonging to teams with a winning record (Wins > Losses)
    // This defines who qualifies as a "Winning Team" opponent.
    const winningRosterIds = data.rosters
        .filter(roster => roster.settings.wins > roster.settings.losses)
        .map(roster => roster.roster_id);

    // 2. Get the target user's Roster ID
    const targetRosterId = findRosterByUserId(user.user_id, data.rosters)?.roster_id;

    if (!targetRosterId) {
        return [0, 0, 0];
    }
    
    // 3. Filter for relevant regular season matchups (based on existing logic)
    let relevantMatchups = data.matchupInfo.filter(
        (matchup) => matchup.week < data.settings.playoff_week_start && !isCurrentActiveWeek(data, matchup.week)
    );

    // If it's the current season, only count completed weeks
    if (data.nflSeasonInfo.season === data.season && data.nflSeasonInfo.season_type !== "post") {
        relevantMatchups = relevantMatchups.filter(
            (matchup) => matchup.week < data.nflSeasonInfo.week
        );
    }
    
    // 4. Iterate through each matchup the user played
    relevantMatchups.forEach((matchup) => {
        const teamMatchup = matchup.matchups.find((m) => m.roster_id === targetRosterId);
        
        // Ensure the target user played this week
        if (teamMatchup) {
            const opponentMatchup = matchup.matchups.find(
                (m) => m.matchup_id === teamMatchup.matchup_id && m.roster_id !== targetRosterId
            );

            // Ensure there was a head-to-head opponent
            if (opponentMatchup) {
                const opponentRosterId = opponentMatchup.roster_id;
                
                // 5. Check if the opponent finished with a winning record
                if (winningRosterIds.includes(opponentRosterId)) {
                    
                    // 6. Tally the result of the game
                    if (teamMatchup.points > opponentMatchup.points) {
                        winsSum++;
                    } else if (teamMatchup.points < opponentMatchup.points) {
                        lossesSum++;
                    } else {
                        tiesSum++;
                    }
                }
            }
        }
    });

    return [winsSum, lossesSum, tiesSum];
};


export const displayRecord = (wins: number, losses: number, ties: number): string => {
    return wins + "-" + losses + "-" + ties;
};

export const calculatePlayoffRecord = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let wins = 0;
    let losses = 0;
    let ties = 0;

    if (!data.matchupInfo || !data.rosters) {
        return [0, 0, 0];
    }

    const targetRosterId = findRosterByUserId(user.user_id, data.rosters)?.roster_id;
    if (!targetRosterId) {
        return [0, 0, 0];
    }

    // Filter for playoff weeks only, excluding bye week for this user
    const playoffMatchups = data.matchupInfo.filter(
        (matchup) => isPlayoffWeek(data, matchup.week) && !isCurrentActiveWeek(data, matchup.week) && !isByeWeekForUser(user.user_id, data, matchup.week)
    );

    playoffMatchups.forEach((matchup) => {
        const teamMatchup = matchup.matchups.find((m) => m.roster_id === targetRosterId);
        
        if (teamMatchup) {
            // Find the opponent in the same matchup_id
            const opponentMatchup = matchup.matchups.find(
                (m) => m.matchup_id === teamMatchup.matchup_id && m.roster_id !== targetRosterId
            );

            // If no opponent found, it's a bye week - don't count it
            if (!opponentMatchup) {
                return;
            }

            // Count the game result
            if (teamMatchup.points > opponentMatchup.points) {
                wins++;
            } else if (teamMatchup.points < opponentMatchup.points) {
                losses++;
            } else {
                ties++;
            }
        }
    });

    return [wins, losses, ties];
};


export const getPlayoffRecordAgainstLeague = (user: SleeperUser, data: LeagueData): [wins: number, losses: number, ties: number] => {
    let winsSum = 0;
    let lossesSum = 0;
    let tiesSum = 0;

    if (!data.matchupInfo || !data.rosters) {
        return [0, 0, 0];
    }

    const targetRosterId = findRosterByUserId(user.user_id, data.rosters)?.roster_id;
    if (!targetRosterId) {
        return [0, 0, 0];
    }

    // Filter for playoff weeks only, excluding bye week for this user
    const playoffMatchups = data.matchupInfo.filter(
        (matchup) => isPlayoffWeek(data, matchup.week) && !isCurrentActiveWeek(data, matchup.week) && !isByeWeekForUser(user.user_id, data, matchup.week)
    );

    // For each playoff week, compare user's score against all other teams
    playoffMatchups.forEach((matchup) => {
        const teamMatchup = matchup.matchups.find((m) => m.roster_id === targetRosterId);
        
        if (teamMatchup) {
            // Compare against all teams in this week
            matchup.matchups.forEach((oppMatchup) => {
                if (oppMatchup.roster_id !== targetRosterId) {
                    // Check if opponent has an actual opponent (not on bye)
                    const oppHasOpponent = matchup.matchups.some(
                        (m) => m.matchup_id === oppMatchup.matchup_id && m.roster_id !== oppMatchup.roster_id
                    );
                    
                    // Only count if opponent is not on bye
                    if (oppHasOpponent) {
                        if (teamMatchup.points > oppMatchup.points) {
                            winsSum++;
                        } else if (teamMatchup.points < oppMatchup.points) {
                            lossesSum++;
                        } else {
                            tiesSum++;
                        }
                    }
                }
            });
        }
    });

    return [winsSum, lossesSum, tiesSum];
};
