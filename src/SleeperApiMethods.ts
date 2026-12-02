import DraftInfo from "./Interfaces/DraftInfo";
import DraftPick from "./Interfaces/DraftPick";
import LeagueData from "./Interfaces/LeagueData";
import MatchupInfo from "./Interfaces/MatchupInfo";
import NFLStandingEntry from "./Interfaces/NFLStandingEntry";
import PlayerYearStats from "./Interfaces/PlayerYearStats";
import { TransactionInfo } from "./Interfaces/SleeperTransaction";
import { populatePositionOrderedLists } from "./Pages/Year Pages/SharedDraftMethods";
import trollData from './Data/trollData.json'; // Import your trollData.json
import archivedLeagueData from './Data/Sleeper Data';

async function getLiveLeagueData(leagueId: string): Promise<LeagueData> {
  const leaguePromise = fetch('https://api.sleeper.app/v1/league/' + leagueId).then(response => response.json());
  const statePromise = fetch('https://api.sleeper.app/v1/state/nfl').then(response => response.json());
  const rosterPromise = fetch(`https://api.sleeper.app/v1/league/${leagueId}/rosters`).then(response => response.json());
  const userPromise = fetch(`https://api.sleeper.app/v1/league/${leagueId}/users`).then(response => response.json());

  const [leagueJson, stateJson, rosterJson, userJson] = await Promise.all([leaguePromise, statePromise, rosterPromise, userPromise]);
  const standingsResponse = await fetch(`https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=${leagueJson.season}`);
  const standingsJson = await standingsResponse.json();
  const standings: NFLStandingEntry[] = standingsJson.children.flatMap((conference: any) =>
    conference.standings.entries.map((entry: any): NFLStandingEntry => ({
      id: entry.team.id,
      name: entry.team.displayName,
      abbreviation: entry.team.abbreviation,
      wins: entry.stats.find((stat: any) => stat.name === "wins")?.value || 0,
      losses: entry.stats.find((stat: any) => stat.name === "losses")?.value || 0,
      ties: entry.stats.find((stat: any) => stat.name === "ties")?.value || 0,
      winPercent: entry.stats.find((stat: any) => stat.name === "winPercent")?.value || 0,
    }))
  );

  for (const user of userJson) {
    const trollMatch = trollData.find(troll => troll['Sleeper ID'] === user.user_id);
    if (trollMatch) {
      user.metadata = user.metadata || {};
      user.metadata.team_name = trollMatch.Nickname;
    }
  }

  leagueJson.nflSeasonInfo = stateJson;
  leagueJson.rosters = rosterJson;
  leagueJson.users = userJson;
  [leagueJson.matchupInfo, leagueJson.transactionInfo] = await Promise.all([
    getMatchupData(leagueJson),
    getTransactionData(leagueJson),
  ]);
  leagueJson.nflStandings = standings;

  return leagueJson;
}

export async function getLeagueData(leagueId: string): Promise<LeagueData[]> {
  const liveLeagueData = await getLiveLeagueData(leagueId);

  return [liveLeagueData, ...archivedLeagueData].sort(
    (firstLeague, secondLeague) => Number(secondLeague.season) - Number(firstLeague.season)
  );
}

export async function getTransactionData(leagueData: LeagueData): Promise<TransactionInfo[]> {
  const maxWeek = leagueData.settings.playoff_week_start + 2;
  return Promise.all(Array.from({ length: maxWeek }, async (_, index) => {
    const week = index + 1;
    const response = await fetch(`https://api.sleeper.app/v1/league/${leagueData.league_id}/transactions/${week}`);
    if (!response.ok) {
      throw new Error(`Could not load ${leagueData.season} week ${week} transactions (HTTP ${response.status}).`);
    }
    const transactions = await response.json();
    if (!Array.isArray(transactions)) {
      throw new Error(`Invalid ${leagueData.season} week ${week} transaction response.`);
    }
    return { week, transactions };
  }));
}



export async function getMatchupData(leagueData: LeagueData): Promise<MatchupInfo[]> {
  const matchups: MatchupInfo[] = [];
  let maxWeek = 0;

  // if (leagueData.nflSeasonInfo.season > leagueData.season || leagueData.nflSeasonInfo.season_type==="post") {
  //   maxWeek = leagueData.settings.playoff_week_start + 2;
  // } else {
  //   maxWeek = leagueData.nflSeasonInfo.week;
  // }
  maxWeek = leagueData.settings.playoff_week_start + 2;
  const apiUrl = 'https://api.sleeper.app/v1/league/' + leagueData.league_id + '/matchups/';

  const fetchMatchup = async (week: number): Promise<MatchupInfo> => {
    const response = await fetch(apiUrl + week);
    const data = await response.json();

    return {
      week,
      matchups: data,
    };
  };

  const promises: Promise<MatchupInfo>[] = [];

  for (let week = 1; week <= maxWeek; week++) {
    promises.push(fetchMatchup(week));
  }

  matchups.push(...(await Promise.all(promises)));

  return matchups;
}

export async function fetchDraftData(draftId: string, leagueId: string, season: string): Promise<[DraftPick[], DraftInfo[],PlayerYearStats[], Record<string, PlayerYearStats[]>]> {
  try {
      let resolvedDraftId = draftId;
      if (season === '2020') {
          const draftLeagueResponse = await fetch('https://api.sleeper.app/v1/league/608357369793056768');
          if (!draftLeagueResponse.ok) {
              throw new Error(`Could not load 2020 draft league (HTTP ${draftLeagueResponse.status}).`);
          }

          const draftLeague: { draft_id?: string } = await draftLeagueResponse.json();
          if (!draftLeague.draft_id) {
              throw new Error('The 2020 draft league did not include a draft ID.');
          }
          resolvedDraftId = draftLeague.draft_id;
      }

      const [picksResponse, infoResponse] = await Promise.all([
          fetch(`https://api.sleeper.app/v1/draft/${resolvedDraftId}/picks`),
          fetch(`https://api.sleeper.app/v1/draft/${resolvedDraftId}`),
      ]);

      if (!picksResponse.ok || !infoResponse.ok) {
          throw new Error(`Could not load draft data (HTTP ${picksResponse.status}/${infoResponse.status}).`);
      }

      const picks: DraftPick[] = await picksResponse.json();
      const info: DraftInfo[] | DraftInfo = await infoResponse.json();

      const playerIds = picks.map((pick) => pick.player_id);
      const playerStatsResponses = await Promise.all(
          playerIds.map((playerId) =>
              fetch(
                  `https://api.sleeper.com/stats/nfl/player/${playerId}?season_type=regular&season=${season}`
              )
          )
      );

      const playerStatsData = (await Promise.all(
          playerStatsResponses.map((response) => response.json())
      )).map((stats, index) => {
          if (stats) return stats as PlayerYearStats;

          const pick = picks[index];
          return {
              player_id: pick.player_id,
              player: { position: pick.metadata.position },
              stats: { pts_half_ppr: 0 },
          } as PlayerYearStats;
      });

      const positionOrderedLists = populatePositionOrderedLists(playerStatsData);

      return [picks, Array.isArray(info) ? info : [info],playerStatsData,positionOrderedLists];
  } catch (error) {
      console.error('Error fetching data:', error);
      throw error;
  }
}

