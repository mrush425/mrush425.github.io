import React, { useEffect, useMemo, useState } from 'react';
import MatchupDisplay from '../../../Components/MatchupDisplay';
import { getMatchupForWeek, getUserSeasonPlace } from '../../../Helper Files/HelperMethods';
import LeagueData from '../../../Interfaces/LeagueData';
import SleeperUser from '../../../Interfaces/SleeperUser';
import { PointComponentProps } from '../PointsStats';

interface Result {
  user: SleeperUser;
  year: string;
  points: number;
  yearsPlayed: number;
  opponent: SleeperUser;
  opponentPoints: number;
  league: LeagueData;
  week: number;
  champion: boolean;
}

type SortKey = 'team' | 'year' | 'points' | 'opponent' | 'opponentPoints';

const teamName = (user: SleeperUser) => user.metadata?.team_name || `User ${user.user_id.substring(0, 4)}`;

const getWinner = (
  league: LeagueData,
  week: number,
  first: SleeperUser,
  second: SleeperUser
): { user: SleeperUser; opponent: SleeperUser; points: number; opponentPoints: number } | undefined => {
  const firstMatchup = getMatchupForWeek(first, week, league);
  const secondMatchup = getMatchupForWeek(second, week, league);
  if (!firstMatchup || !secondMatchup ||
      !Number.isFinite(firstMatchup.points) || !Number.isFinite(secondMatchup.points)) {
    console.warn(`Cannot calculate ${league.season} week ${week} playoff winner: scores are missing.`);
    return undefined;
  }

  // Match the playoff bracket's two-decimal score comparisons.
  const firstPoints = Number(firstMatchup.points.toFixed(2));
  const secondPoints = Number(secondMatchup.points.toFixed(2));
  if (firstPoints === secondPoints) {
    console.warn(`Cannot calculate ${league.season} week ${week} playoff winner: matchup is tied.`);
    return undefined;
  }
  return firstPoints > secondPoints
    ? { user: first, opponent: second, points: firstPoints, opponentPoints: secondPoints }
    : { user: second, opponent: first, points: secondPoints, opponentPoints: firstPoints };
};

const getResults = (data: LeagueData[]): Result[] => {
  const yearsByUser = new Map<string, Set<string>>();
  data.forEach(league => league.users.forEach(user => {
    const years = yearsByUser.get(user.user_id) ?? new Set<string>();
    years.add(league.season);
    yearsByUser.set(user.user_id, years);
  }));

  const results: Result[] = [];
  data.forEach(league => {
    const year = Number(league.season);
    const firstWeek = league.settings.playoff_week_start;
    const secondWeek = firstWeek + 1;
    const isWeekComplete = (week: number) => league.status === 'complete' ||
      Number(league.nflSeasonInfo?.season) > year ||
      (league.nflSeasonInfo?.season === league.season && week < league.nflSeasonInfo.week);
    if (!Number.isInteger(year) || !Number.isInteger(firstWeek) || firstWeek <= 0 ||
        !isWeekComplete(secondWeek)) return;

    const seeds = Array.from({ length: 6 }, (_, index) =>
      league.users.find(user => getUserSeasonPlace(user.user_id, league) === index + 1)
    );
    if (seeds.some(user => !user)) {
      console.warn(`Cannot calculate ${league.season} championship finalists: playoff seeds are missing.`);
      return;
    }
    const [seed1, seed2, seed3, seed4, seed5, seed6] = seeds;
    if (!seed1 || !seed2 || !seed3 || !seed4 || !seed5 || !seed6) return;

    const firstWinner = getWinner(league, firstWeek, seed3, seed6);
    const secondWinner = getWinner(league, firstWeek, seed4, seed5);
    if (!firstWinner || !secondWinner) return;
    const finalist1 = getWinner(league, secondWeek, seed1, secondWinner.user);
    const finalist2 = getWinner(league, secondWeek, seed2, firstWinner.user);
    if (!finalist1 || !finalist2) return;

    const championshipWeek = firstWeek + 2;
    const champion = isWeekComplete(championshipWeek)
      ? getWinner(league, championshipWeek, finalist1.user, finalist2.user)
      : undefined;
    const lowest = Math.min(finalist1.points, finalist2.points);
    [finalist1, finalist2].filter(finalist => finalist.points === lowest).forEach(finalist => {
      results.push({
        ...finalist,
        year: league.season,
        yearsPlayed: yearsByUser.get(finalist.user.user_id)?.size ?? 0,
        league,
        week: secondWeek,
        champion: champion?.user.user_id === finalist.user.user_id,
      });
    });
  });
  return results.sort((a, b) => a.points - b.points || Number(b.year) - Number(a.year) ||
    a.user.user_id.localeCompare(b.user.user_id));
};

const LowestScoreToMakeChampionship: React.FC<PointComponentProps> = ({ data, minYears = 0 }) => {
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: 'ascending' | 'descending' }>({
    key: 'points', direction: 'ascending',
  });
  const allResults = useMemo(() => getResults(data), [data]);
  const results = useMemo(() => {
    const filtered = allResults.filter(result => result.yearsPlayed >= minYears);
    return filtered.sort((a, b) => {
      let comparison: number;
      switch (sortConfig.key) {
        case 'team': comparison = teamName(a.user).localeCompare(teamName(b.user)); break;
        case 'year': comparison = Number(a.year) - Number(b.year); break;
        case 'points': comparison = a.points - b.points; break;
        case 'opponent': comparison = teamName(a.opponent).localeCompare(teamName(b.opponent)); break;
        case 'opponentPoints': comparison = a.opponentPoints - b.opponentPoints; break;
      }
      return (sortConfig.direction === 'ascending' ? comparison : -comparison) ||
        a.points - b.points || Number(b.year) - Number(a.year) || a.user.user_id.localeCompare(b.user.user_id);
    });
  }, [allResults, minYears, sortConfig]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [showMobileDetail, setShowMobileDetail] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const resultKey = (result: Result) => `${result.year}-${result.user.user_id}`;
  const selected = results.find(result => resultKey(result) === selectedKey) ?? results[0];

  const handleSort = (key: SortKey) => {
    if (selected) setSelectedKey(resultKey(selected));
    setSortConfig(previous => ({
      key,
      direction: previous.key === key && previous.direction === 'ascending' ? 'descending' : 'ascending',
    }));
  };

  const selectResult = (result: Result) => {
    setSelectedKey(resultKey(result));
    if (isMobile) setShowMobileDetail(true);
  };

  return (
    <div className="regular-season-points">
      {results.length === 0 ? (
        <div className="notImplementedMessage">No qualifying championship scores found.</div>
      ) : (
        <>
          {isMobile && showMobileDetail && (
            <button type="button" className="mobile-back-button" onClick={() => setShowMobileDetail(false)}>
              ← Back to List
            </button>
          )}
          <div className="two-pane-layout">
            <div className={`main-table-pane ${isMobile && showMobileDetail ? 'mobile-hidden' : ''}`}>
              <table className="leagueStatsTable regular-season-table selectable-table">
                <thead>
                  <tr>
                    {([
                      ['team', 'Team (Years)'],
                      ['year', 'Year'],
                      ['points', 'Points'],
                      ['opponent', 'Opponent'],
                      ['opponentPoints', 'Opp Score'],
                    ] as [SortKey, string][]).map(([key, label]) => (
                      <th key={key} className="sortable" aria-sort={sortConfig.key === key ? sortConfig.direction : 'none'}>
                        <button type="button" className="point-breakdown-cell-button" onClick={() => handleSort(key)}>
                          {label}{sortConfig.key === key ? (sortConfig.direction === 'ascending' ? ' ▲' : ' ▼') : ''}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {results.map((result, index) => (
                    <tr
                      key={resultKey(result)}
                      className={`${result === selected ? 'active selected-row' : ''} ${index % 2 === 0 ? 'even-row' : 'odd-row'}`}
                      onClick={() => selectResult(result)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          selectResult(result);
                        }
                      }}
                      tabIndex={0}
                    >
                      <td className="team-name-cell">
                        {teamName(result.user)} ({result.yearsPlayed})
                        {result.champion && <> <span role="img" aria-label="Troll Bowl champion" title="Won the Troll Bowl this year">🏆</span></>}
                      </td>
                      <td>{result.year}</td>
                      <td>{result.points.toFixed(2)}</td>
                      <td>{teamName(result.opponent)}</td>
                      <td>{result.opponentPoints.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={`detail-pane-wrapper ${isMobile && !showMobileDetail ? 'mobile-hidden' : ''}`}>
              <MatchupDisplay
                user1={selected.user}
                user2={selected.opponent}
                data={selected.league}
                week={selected.week}
                title={`${teamName(selected.user)} vs ${teamName(selected.opponent)} — Week ${selected.week}, ${selected.year}`}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default LowestScoreToMakeChampionship;
