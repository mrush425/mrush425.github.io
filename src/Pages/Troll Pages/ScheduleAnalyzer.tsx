import React, { useMemo } from 'react';
import LeagueData from '../../Interfaces/LeagueData';
import { analyzeScheduleRecords, ScheduleRecordAnalysis } from '../../Helper Files/RecordCalculations';

interface ScheduleAnalyzerProps {
  userId: string;
  userName: string;
  leagueData: LeagueData[];
}

type RecordTotals = ScheduleRecordAnalysis['average'];

const addRecords = (records: RecordTotals[]): RecordTotals =>
  records.reduce(
    (total, record) => ({
      wins: total.wins + record.wins,
      losses: total.losses + record.losses,
      ties: total.ties + record.ties,
    }),
    { wins: 0, losses: 0, ties: 0 }
  );

const formatRecord = ({ wins, losses, ties }: RecordTotals): string => {
  const format = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${format(wins)}-${format(losses)}-${format(ties)}`;
};

const ScheduleAnalyzer: React.FC<ScheduleAnalyzerProps> = ({ userId, userName, leagueData }) => {
  const seasons = useMemo(() => leagueData.flatMap((league) => {
    const year = Number(league.season);
    const user = league.users.find((entry) => entry.user_id === userId);
    const analysis = user && Number.isFinite(year) ? analyzeScheduleRecords(user, league) : undefined;
    return analysis ? [{ year, analysis }] : [];
  }).sort((first, second) => second.year - first.year), [leagueData, userId]);

  const career = useMemo(() => ({
    actual: addRecords(seasons.map(({ analysis }) => analysis.actual.record)),
    average: addRecords(seasons.map(({ analysis }) => analysis.average)),
    againstEveryone: addRecords(seasons.map(({ analysis }) => analysis.againstEveryone)),
    best: addRecords(seasons.map(({ analysis }) => analysis.best.record)),
    worst: addRecords(seasons.map(({ analysis }) => analysis.worst.record)),
  }), [seasons]);

  if (seasons.length === 0) {
    return (
      <main className="container py-3">
        <h2>{userName} Schedule Analyzer</h2>
        <p>No schedule data is available for this troll.</p>
      </main>
    );
  }

  return (
    <main className="container-fluid py-3">
      <h2>{userName} Schedule Analyzer</h2>

      <h3>Career Summary</h3>
      <div className="table-responsive">
        <table aria-label="Career Summary">
          <thead>
            <tr>
              <th scope="col">Actual</th>
              <th scope="col">Average schedule</th>
              <th scope="col">Record against everyone</th>
              <th scope="col">Best case each year</th>
              <th scope="col">Worst case each year</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{formatRecord(career.actual)}</td>
              <td>{formatRecord(career.average)}</td>
              <td>{formatRecord(career.againstEveryone)}</td>
              <td>{formatRecord(career.best)}</td>
              <td>{formatRecord(career.worst)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>By Season</h3>
      <div className="table-responsive">
        <table aria-label="By Season">
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col">Actual record</th>
              <th scope="col">Average schedule</th>
              <th scope="col">Record against everyone</th>
              <th scope="col">Best schedule</th>
              <th scope="col">Worst schedule</th>
              <th scope="col">Actual vs. average</th>
            </tr>
          </thead>
          <tbody>
            {seasons.map(({ year, analysis }) => {
              const difference =
                analysis.actual.record.wins + analysis.actual.record.ties / 2 -
                analysis.average.wins - analysis.average.ties / 2;
              const bestName =
                analysis.best.schedule.metadata?.team_name || analysis.best.schedule.display_name;
              const worstName =
                analysis.worst.schedule.metadata?.team_name || analysis.worst.schedule.display_name;
              return (
                <tr key={year}>
                  <th scope="row">{year}</th>
                  <td>{formatRecord(analysis.actual.record)}</td>
                  <td>{formatRecord(analysis.average)}</td>
                  <td>{formatRecord(analysis.againstEveryone)}</td>
                  <td>{bestName} ({formatRecord(analysis.best.record)})</td>
                  <td>{worstName} ({formatRecord(analysis.worst.record)})</td>
                  <td>{difference >= 0 ? '+' : ''}{difference.toFixed(1)} win-equivalents</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
};

export default ScheduleAnalyzer;
