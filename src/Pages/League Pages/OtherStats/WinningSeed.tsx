import React, { useEffect, useMemo, useState } from 'react';
import {
  BOWL_NAMES, getBowlParticipants, getBowlWeeks, getBowlWinner, getUserSeasonPlace,
} from '../../../Helper Files/HelperMethods';
import { OtherComponentProps } from '../../../Interfaces/OtherStatItem';

type Bowl = typeof BOWL_NAMES[number];

const SEED_RANGES: Record<Bowl, [number, number]> = {
  'Troll Bowl': [1, 6],
  'Bengal Bowl': [1, 6],
  'Koozie Bowl': [3, 6],
  'Toilet Bowl': [7, 12],
  'Diarrhea Bowl': [7, 12],
  'Butler Bowl': [9, 12],
};

const WinningSeed: React.FC<OtherComponentProps> = ({ data }) => {
  const [bowl, setBowl] = useState<Bowl>('Troll Bowl');
  const [selectedSeed, setSelectedSeed] = useState<number | null>(null);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [showMobileDetail, setShowMobileDetail] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [firstSeed, lastSeed] = SEED_RANGES[bowl];
  const winners = useMemo(() => {
    const results: { seed: number; year: string; name: string }[] = [];

    for (const league of data) {
      const year = Number(league.season);
      const weeks = getBowlWeeks(bowl, league);
      const completed = Number.isInteger(year) && weeks.every(week =>
        league.status === 'complete' || Number(league.nflSeasonInfo?.season) > year ||
        (league.nflSeasonInfo?.season === league.season &&
          Number.isFinite(league.nflSeasonInfo.week) && week < league.nflSeasonInfo.week)
      );
      if (!completed) continue;

      const participants = getBowlParticipants(bowl, league);
      if (!participants[0] || !participants[1]) continue;
      const scoresPresent = weeks.every(week => {
        const entries = league.matchupInfo.filter(entry => entry.week === week);
        return entries.length === 1 && participants.every(user => {
          const roster = league.rosters.find(item => item.owner_id === user?.user_id);
          const scores = entries[0].matchups.filter(matchup => matchup.roster_id === roster?.roster_id);
          return !!roster && scores.length === 1 && Number.isFinite(scores[0].points);
        });
      });
      if (!scoresPresent) {
        console.warn(`Cannot calculate ${year} ${bowl}: completed bowl scores are missing.`);
        continue;
      }

      const [winner] = getBowlWinner(bowl, league);
      if (!winner) continue;
      const seed = getUserSeasonPlace(winner.user_id, league);
      if (seed < firstSeed || seed > lastSeed) {
        console.warn(`Cannot count ${year} ${bowl}: winner has invalid seed ${seed}.`);
        continue;
      }
      results.push({ seed, year: league.season, name: winner.metadata.team_name });
    }

    return results.sort((a, b) => Number(b.year) - Number(a.year));
  }, [data, bowl, firstSeed, lastSeed]);

  const seeds = Array.from({ length: lastSeed - firstSeed + 1 }, (_, index) => firstSeed + index);
  const selectedWinners = winners.filter(winner => winner.seed === selectedSeed);

  const selectSeed = (seed: number) => {
    setSelectedSeed(seed);
    if (isMobile) setShowMobileDetail(true);
  };

  return (
    <div className="regular-season-records">
      <div className="recordsFilter filter-style">
        <label htmlFor="winning-seed-bowl">Bowl</label>
        <select
          id="winning-seed-bowl"
          className="recordsDropdown"
          value={bowl}
          onChange={event => {
            setBowl(event.target.value as Bowl);
            setSelectedSeed(null);
            setShowMobileDetail(false);
          }}
        >
          {BOWL_NAMES.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>
      {isMobile && showMobileDetail && (
        <button type="button" className="mobile-back-button" onClick={() => setShowMobileDetail(false)}>
          Back to List
        </button>
      )}
      <div className="two-pane-layout">
        <div className={`main-table-pane ${isMobile && showMobileDetail ? 'mobile-hidden' : ''}`}>
          <table className="leagueStatsTable regular-season-table selectable-table">
            <thead><tr><th>Seed</th><th>Wins</th></tr></thead>
            <tbody>
              {seeds.map((seed, index) => (
                <tr
                  key={seed}
                  className={`${selectedSeed === seed ? 'active selected-row' : ''} ${index % 2 === 0 ? 'even-row' : 'odd-row'}`}
                  onClick={() => selectSeed(seed)}
                >
                  <td><button type="button" className="point-breakdown-cell-button" aria-label={`Show winners for seed ${seed}`}>{seed}</button></td>
                  <td>{winners.filter(winner => winner.seed === seed).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={`detail-pane-wrapper ${isMobile && !showMobileDetail ? 'mobile-hidden' : ''}`}>
          {selectedSeed === null ? (
            <div className="notImplementedMessage">Select a seed to see its winners.</div>
          ) : (
            <div className="detail-pane">
              <h4>{bowl} Winners - Seed {selectedSeed}</h4>
              {selectedWinners.length === 0 ? <p>No winners for this seed.</p> : (
                <table className="leagueStatsTable">
                  <thead><tr><th>Year</th><th>Winner</th></tr></thead>
                  <tbody>
                    {selectedWinners.map(winner => (
                      <tr key={winner.year}><td>{winner.year}</td><td>{winner.name}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WinningSeed;
