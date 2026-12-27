import React, { useMemo } from 'react';
import { getBowlParticipants, getBowlWeeks } from '../../../Helper Files/HelperMethods';
import LeagueData from '../../../Interfaces/LeagueData';
import { OtherComponentProps } from '../../../Interfaces/OtherStatItem';

interface ShouldHaveBeenYouRow {
  year: number;
  playerId: string;
  playerName: string;
  score: number;
  butlerName: string;
  butlerScore: number;
}

const getScoreForWeeks = (userId: string, league: LeagueData, weeks: number[]): number | undefined => {
  const roster = league.rosters.find((entry) => entry.owner_id === userId);
  if (!roster) return undefined;

  let total = 0;
  for (const week of weeks) {
    const entries = league.matchupInfo.filter((entry) => entry.week === week);
    if (entries.length !== 1) return undefined;
    const scores = entries[0].matchups.filter((matchup) => matchup.roster_id === roster.roster_id);
    if (scores.length !== 1 || !Number.isFinite(scores[0].points)) return undefined;
    total += scores[0].points;
  }

  return Math.round(total * 100) / 100;
};

export const buildShouldHaveBeenYouRows = (data: LeagueData[]): ShouldHaveBeenYouRow[] => {
  const rows: ShouldHaveBeenYouRow[] = [];

  for (const league of data) {
    const year = Number(league.season);
    if (!Number.isInteger(year)) continue;

    const weeks = getBowlWeeks('Butler Bowl', league);
    const isComplete = weeks.every((week) =>
      league.status === 'complete' ||
      Number(league.nflSeasonInfo?.season) > year ||
      (league.nflSeasonInfo?.season === league.season &&
        Number.isFinite(league.nflSeasonInfo.week) && week < league.nflSeasonInfo.week)
    );
    if (!isComplete) continue;

    const [firstButler, secondButler] = getBowlParticipants('Butler Bowl', league);
    if (!firstButler || !secondButler) continue;

    const firstScore = getScoreForWeeks(firstButler.user_id, league, weeks);
    const secondScore = getScoreForWeeks(secondButler.user_id, league, weeks);
    if (firstScore === undefined || secondScore === undefined || firstScore === secondScore) {
      continue;
    }

    const butler = firstScore < secondScore ? firstButler : secondButler;
    const butlerScore = Math.min(firstScore, secondScore);
    for (const user of league.users) {
      const score = getScoreForWeeks(user.user_id, league, weeks);
      if (score === undefined || score >= butlerScore) continue;

      rows.push({
        year,
        playerId: user.user_id,
        playerName: user.metadata?.team_name || user.display_name || `User ${user.user_id.slice(0, 4)}`,
        score,
        butlerName: butler.metadata?.team_name || butler.display_name || `User ${butler.user_id.slice(0, 4)}`,
        butlerScore,
      });
    }
  }

  return rows.sort((first, second) =>
    second.year - first.year || second.score - first.score || first.playerName.localeCompare(second.playerName)
  );
};

const ShouldHaveBeenYou: React.FC<OtherComponentProps> = ({ data, minYears = 0 }) => {
  const rows = useMemo(() => {
    const yearsPlayed = new Map<string, number>();
    data.forEach((league) => league.users.forEach((user) => {
      yearsPlayed.set(user.user_id, (yearsPlayed.get(user.user_id) ?? 0) + 1);
    }));
    return buildShouldHaveBeenYouRows(data)
      .filter((row) => (yearsPlayed.get(row.playerId) ?? 0) >= minYears);
  }, [data, minYears]);

  if (rows.length === 0) {
    return <div className="notImplementedMessage">No teams finished below a Butler Bowl loser's score.</div>;
  }

  return (
    <div className="table-responsive">
      <table className="leagueStatsTable regular-season-table">
        <thead>
          <tr>
            <th>Year</th>
            <th>Player</th>
            <th>Score</th>
            <th>Butler</th>
            <th>Butler Score</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.year}-${row.playerId}`}>
              <td>{row.year}</td>
              <td>{row.playerName}</td>
              <td>{row.score.toFixed(2)}</td>
              <td>{row.butlerName}</td>
              <td>{row.butlerScore.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default ShouldHaveBeenYou;
