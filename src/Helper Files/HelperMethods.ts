import LeagueData from "../Interfaces/LeagueData";
import PlayoffData, { PlayoffMatchup } from "../Interfaces/PlayoffData";
import SleeperRoster from "../Interfaces/SleeperRoster";
import SleeperUser from "../Interfaces/SleeperUser";
import playoffJsonData from '../Data/playoffs.json'; // Import your trollData.json
import Matchup from "../Interfaces/Matchup";
import PlayerYearStats from "../Interfaces/PlayerYearStats";
import yearTrollData from '../Data/yearTrollData.json';
import playerData from '../Data/players.json';

/**
 * Player name overrides - use this to customize how certain players are displayed.
 * Key: playerId, Value: override name
 */
export const PLAYER_NAME_OVERRIDES: Record<string, string> = {
  '4017': 'DePoop Poopson',      // Deshaun Watson
  '1264': 'Justurd Buttker',     // Justin Tucker
};

/**
 * Player image overrides - use this to customize player images.
 * Key: playerId, Value: image URL (can be external URL or require() for local images)
 * 
 * For local images, place them in Helper Files/Override Images/ and use:
 * '4017': require('./Override Images/player-name.png'),
 * 
 * For external URLs:
 * '4017': 'https://example.com/custom-image.png',
 */
export const PLAYER_IMAGE_OVERRIDES: Record<string, string> = {
  '4017': require('./Override Images/Poop Watson.png'),   // Deshaun Watson
  '1264': require('./Override Images/Poop Tucker.png'),   // Justin Tucker
};

/**
 * Gets a football player's image URL by playerId.
 * Checks for image overrides first, then returns the Sleeper CDN URL.
 * 
 * @param playerId - The player's sleeper ID (or team abbreviation for DEF)
 * @param position - The player's position (used to determine if DEF)
 * @returns The player's image URL
 */
export function getPlayerImageUrl(playerId: string, position: string): string {
  // Check for override first
  if (PLAYER_IMAGE_OVERRIDES[playerId]) {
    return PLAYER_IMAGE_OVERRIDES[playerId];
  }
  
  // DEF uses team logos
  if (position === 'DEF') {
    return `https://sleepercdn.com/images/team_logos/nfl/${playerId.toLowerCase()}.png`;
  }
  
  // Regular players use player images
  return `https://sleepercdn.com/content/nfl/players/${playerId}.jpg`;
}

/**
 * Gets the fallback image URL for when a player image fails to load.
 * 
 * @param position - The player's position (used to determine if DEF)
 * @returns The fallback image URL
 */
export function getFallbackImageUrl(position: string): string {
  return position === 'DEF'
    ? 'https://sleepercdn.com/images/fallback_team_logo.png'
    : 'https://sleepercdn.com/images/fallback_player_image.png';
}

/**
 * Gets a football player's name by playerId.
 * Handles both regular players and defenses (DEF).
 * Checks for name overrides first, then falls back to player data.
 * 
 * @param playerId - The player's sleeper ID (or team abbreviation for DEF)
 * @returns The player's display name
 */
export function getPlayerName(playerId: string): string {
  // Check for override first
  if (PLAYER_NAME_OVERRIDES[playerId]) {
    return PLAYER_NAME_OVERRIDES[playerId];
  }
  
  const player = (playerData as any)[playerId];
  if (!player) return 'Unknown';
  
  return player.full_name || `${player.first_name || ''} ${player.last_name || ''}`.trim() || 'Unknown';
}

export function findRosterByUserId(user_id: string, rosters: SleeperRoster[]): SleeperRoster | undefined {
    return rosters.find((roster) => roster.owner_id === user_id);
}

export function findUserByRosterId(roster_id: number, data: LeagueData): SleeperUser | undefined {
    return data.users.find(u => u.user_id === data.rosters.find(r => r.roster_id === roster_id)?.owner_id)
}

export function compareRostersByRegularSeasonFinish(a: SleeperRoster, b: SleeperRoster): number {
    return b.settings.wins - a.settings.wins ||
        b.settings.fpts - a.settings.fpts ||
        b.settings.fpts_decimal - a.settings.fpts_decimal;
}

export function getUserSeasonPlace(user_id: string, data: LeagueData): number {
    const sortedData = data.rosters.slice().sort(compareRostersByRegularSeasonFinish);

    return sortedData.findIndex((user) => user.owner_id === user_id) + 1;
}

// =============================================================================
// PLAYOFF / WEEK INCLUSION HELPERS
// =============================================================================

/**
 * Seeds that have a first-round playoff bye.
 * In our 12-team league: seeds 1,2 (winners bracket top) and 7,8 (losers bracket top).
 */
export const BYE_SEEDS = [1, 2, 7, 8];

/**
 * Returns the playoff start week for the league.
 * Falls back to Infinity if not set (effectively treating all weeks as regular season).
 */
export function getPlayoffStartWeek(league: LeagueData): number {
    return league.settings.playoff_week_start || Infinity;
}

/**
 * Returns true if the given week is a playoff week.
 */
export function isPlayoffWeek(league: LeagueData, week: number): boolean {
    return week >= getPlayoffStartWeek(league);
}

/**
 * Returns true when a week is the active NFL week for this league's season.
 */
export function isCurrentActiveWeek(league: LeagueData, week: number): boolean {
    return (
        league.nflSeasonInfo?.season === league.season &&
        league.nflSeasonInfo?.week === week
    );
}

/**
 * Returns true if the user has a first-round playoff bye (seeds 1,2,7,8).
 */
export function userHasPlayoffBye(userId: string, league: LeagueData): boolean {
    const seed = getUserSeasonPlace(userId, league);
    return BYE_SEEDS.includes(seed);
}

/**
 * Returns true if the given week is a bye week for the specified user.
 * Only the first playoff week can be a bye, and only for seeds 1,2,7,8.
 */
export function isByeWeekForUser(userId: string, league: LeagueData, week: number): boolean {
    if (week !== getPlayoffStartWeek(league)) return false;
    return userHasPlayoffBye(userId, league);
}

/**
 * Returns true if a week matches the regular season/playoffs filter
 * (without user-specific bye week logic).
 */
export function weekMatchesFilter(
    league: LeagueData,
    week: number,
    includeRegularSeason: boolean,
    includePlayoffs: boolean
): boolean {
    const playoff = isPlayoffWeek(league, week);
    if (playoff && !includePlayoffs) return false;
    if (!playoff && !includeRegularSeason) return false;
    return true;
}

/**
 * Returns true if the specified week should be included for the given user
 * based on regular season/playoffs filter AND bye week logic.
 */
export function shouldIncludeWeek(
    league: LeagueData,
    week: number,
    userId: string,
    includeRegularSeason: boolean,
    includePlayoffs: boolean
): boolean {
    if (!weekMatchesFilter(league, week, includeRegularSeason, includePlayoffs)) return false;
    if (isByeWeekForUser(userId, league, week)) return false;
    return true;
}

/**
 * Function to retrieve overall place from yearTrollData.
 * Safely converts the value to a number, handling undefined, null, or empty string ("").
 * @returns {number | undefined} The overall place as a number, or undefined if missing/invalid.
 */
export const getOverallPlace = (userId: string, season: string): number | undefined => {
    
    const yearData = yearTrollData.find(
        (yd: any) => yd.year === Number.parseFloat(season)
    );

    if (!yearData) return undefined;

    const playerData = (yearData.data as any[]).find(
        (pd: any) => pd.sleeper_id === userId
    );
    
    const placeValue = playerData?.place; 
    
    // 1. Check if the value exists and is not an empty string
    if (placeValue === undefined || placeValue === null) {
        return undefined;
    }

    // 2. Safely convert to number
    const numberValue = Number(placeValue);
    
    // 3. Check if the result is actually a valid number
    if (isNaN(numberValue)) {
        return undefined; 
    }
    
    return numberValue; 
};

export const BOWL_NAMES = [
  "Troll Bowl", "Bengal Bowl", "Koozie Bowl", "Toilet Bowl", "Diarrhea Bowl", "Butler Bowl",
] as const;

export function getBowlWeeks(bowlName: string, data: LeagueData): number[] {
  const start = data.settings.playoff_week_start;
  return bowlName === "Butler Bowl" || bowlName === "Koozie Bowl"
    ? [start + 1, start + 2]
    : [start + 2];
}

export function getBowlParticipants(bowlName: string, data: LeagueData): [SleeperUser | undefined, SleeperUser | undefined] {
  const selectedSeasonData: PlayoffData | undefined = playoffJsonData.find(d => d['year'].toString() === data.season)

  // Initialize the variables with default values
  let playoffMatchupId1: string = "";
  let playoffMatchupId2: string = "";

  switch(bowlName){
    case "Troll Bowl":
      playoffMatchupId1="25";
      playoffMatchupId2="26";
    break;
    case "Bengal Bowl":
      playoffMatchupId1="27";
      playoffMatchupId2="28";
    break;
    case "Koozie Bowl":
      playoffMatchupId1="29";
      playoffMatchupId2="30";
    break;
    case "Toilet Bowl":
      playoffMatchupId1="31";
      playoffMatchupId2="32";
    break;
    case "Diarrhea Bowl":
      playoffMatchupId1="33";
      playoffMatchupId2="34";
    break;
    case "Butler Bowl":
      playoffMatchupId1="35";
      playoffMatchupId2="36";
    break;
  }

  const playoffMatchup1: PlayoffMatchup | undefined = selectedSeasonData?.data.find((matchup) => matchup.matchupId.toString() === playoffMatchupId1);
  const playoffMatchup2: PlayoffMatchup | undefined = selectedSeasonData?.data.find((matchup) => matchup.matchupId.toString() === playoffMatchupId2);

  return [
    data.users.find(u => u.user_id === playoffMatchup1?.user_id),
    data.users.find(u => u.user_id === playoffMatchup2?.user_id),
  ];
}

export function getBowlWinner(bowlName: string, data: LeagueData): [SleeperUser|undefined, SleeperUser|undefined, string]{
      const [user1, user2] = getBowlParticipants(bowlName, data);
      const playoffStart = data.settings.playoff_week_start;
      if(user1 && user2){
        let points1:number = Number(getScoreStringForWeek(user1, playoffStart+2,data));
        let points2:number = Number(getScoreStringForWeek(user2, playoffStart+2,data))

        if(bowlName==="Butler Bowl" || bowlName==="Koozie Bowl"){
          points1+=Number(getScoreStringForWeek(user1, playoffStart+1,data));
          points2+=Number(getScoreStringForWeek(user2, playoffStart+1,data));
        }

          if(points1>points2){
              const winString=user1.metadata.team_name + " defeated " + user2.metadata.team_name + ": " + points1 + " - " + points2;
              return [user1,user2,winString];
          }
          else{
            const winString=user2.metadata.team_name + " defeated " + user1.metadata.team_name + ": " + points2 + " - " + points1;
              return [user2,user1,winString];
          }
      }
  return [undefined,undefined,"Season not finished"]; 
}

export function getLeagueWinner(data: LeagueData): SleeperUser|undefined {
const [user1,user2,winnerString] = getBowlWinner("Troll Bowl", data);
return user1;
}

export function getMatchupForWeek(user: SleeperUser, week: Number, data: LeagueData): Matchup|undefined{
  const roster = data.rosters.find(r => r.owner_id === user.user_id);
  if (!roster) return undefined;
  const weekMatchup = data.matchupInfo.find((matchup) => matchup.week === week);
  if(!weekMatchup) return undefined;
  return weekMatchup.matchups.find(m => m.roster_id === roster.roster_id);
}


export function getScoreStringForWeek(user: SleeperUser, week: Number, data: LeagueData): string {
    const matchup = getMatchupForWeek(user,week,data);
    if(!matchup) return "0";
    return matchup.points.toFixed(2);
  };

  export function getScoreForWeek(user: SleeperUser, week: Number, data: LeagueData): number{
    return Number.parseFloat(getScoreStringForWeek(user,week,data));
  }

  export function getAveragePointsMap(data: LeagueData): Map<string,number>{
    let averagePointsMap: Map<string, number> = new Map();
    let relevantMatchups;
    
    data.users.forEach((team) => {
      // Find the matchupInfo for the current team
      let teamRosterId = findRosterByUserId(team.user_id, data.rosters)?.roster_id;

      if (data.nflSeasonInfo.season === data.season) {
        relevantMatchups = data.matchupInfo.filter(
          (matchup) =>
            matchup.week < data.nflSeasonInfo.week &&
            matchup.week < data.settings.playoff_week_start &&
            matchup.matchups.some((m) => m.roster_id === teamRosterId)
        );
      }
      else {
        relevantMatchups = data.matchupInfo.filter(  
          (matchup) =>
            matchup.week < data.settings.playoff_week_start &&
            matchup.matchups.some((m) => m.roster_id === teamRosterId)
        );
      }
      let total:number = 0;
      let count:number = 0;
      relevantMatchups.forEach((matchup) => {
        const teamMatchup: Matchup | undefined = matchup.matchups.find((m) => m.roster_id === teamRosterId);
        if (teamMatchup) {
          total+=teamMatchup.points;
          count++;
        }
      });
      averagePointsMap.set(team.user_id, (total/count));
    });
    return averagePointsMap;
  }

  export function getAveragePointsMapAsOfWeek(data: LeagueData, asOfWeek: number): Map<string,number>{
    let averagePointsMap: Map<string, number> = new Map();
    let relevantMatchups;
    
    data.users.forEach((team) => {
      // Find the matchupInfo for the current team
      let teamRosterId = findRosterByUserId(team.user_id, data.rosters)?.roster_id;


      relevantMatchups = data.matchupInfo.filter(
        (matchup) =>
          matchup.week < data.nflSeasonInfo.week &&
          matchup.week < asOfWeek &&
          matchup.week < data.settings.playoff_week_start &&
          matchup.matchups.some((m) => m.roster_id === teamRosterId)
      );
      

      let total:number = 0;
      let count:number = 0;
      relevantMatchups.forEach((matchup) => {
        const teamMatchup: Matchup | undefined = matchup.matchups.find((m) => m.roster_id === teamRosterId);
        if (teamMatchup) {
          total+=teamMatchup.points;
          count++;
        }
      });
      averagePointsMap.set(team.user_id, (total/count));
    });
    return averagePointsMap;
  }

  export function getLast3WeeksAveragePointsMap(data: LeagueData): Map<string, number> {
    let averagePointsMap: Map<string, number> = new Map();
    
    // Determine the current week based on the season context
    const currentWeek = data.nflSeasonInfo.season === data.season 
      ? data.nflSeasonInfo.week - 1 
      : 100;
  
    data.users.forEach((team) => {
      // Find the roster ID for the current team
      let teamRosterId = findRosterByUserId(team.user_id, data.rosters)?.roster_id;
  
      // Calculate the range of weeks to include in the average (last 3 weeks)
      const startWeek = data.nflSeasonInfo.season_type!=="post" ? Math.max(1, currentWeek - 2) : data.settings.playoff_week_start-3;
      console.log("start week" + startWeek);
      // Filter matchups to get only those for the last 3 weeks and before playoffs
      const relevantMatchups = data.matchupInfo.filter(
        (matchup) =>
          matchup.week >= startWeek &&
          (matchup.week <= currentWeek || data.nflSeasonInfo.season_type==="post") &&
          matchup.week < data.settings.playoff_week_start &&
          matchup.matchups.some((m) => m.roster_id === teamRosterId)
      );
  
      // Calculate the average points for the last 3 weeks
      let total = 0;
      let count = 0;
      relevantMatchups.forEach((matchup) => {
        const teamMatchup: Matchup | undefined = matchup.matchups.find((m) => m.roster_id === teamRosterId);
        if (teamMatchup) {
          total += teamMatchup.points;
          count++;
        }
      });
  
      // Set the average in the map; handle cases where count could be zero
      averagePointsMap.set(team.user_id, count > 0 ? total / count : 0);
    });
  
    return averagePointsMap;
  }

  export async function projectedPointsInWeek(user: SleeperUser, week: number, data: LeagueData): Promise<number>{
    let projectedPoints: number = 0;
    const rosterId = findRosterByUserId(user.user_id, data.rosters)?.roster_id;
    if(!rosterId) return 0;

        // Efficiently find the matchup for the given roster ID:
    const matchup = data.matchupInfo[week - 1].matchups.find(
      (matchup: Matchup) => matchup.roster_id === rosterId
    );

    if (!matchup) return 0;

    // Efficiently calculate projected points for all starters using Promise.all
    const starterPromises = matchup.starters.map(async (playerId) => {
      return await projectedPointsInWeekForPlayer(playerId, week, data);
    });
  
    // Wait for all starter projections to resolve before summing
    const starterPoints = await Promise.all(starterPromises);
  
    projectedPoints = starterPoints.reduce((sum, points) => sum + points, 0);
  
    return projectedPoints;
  }

  export async function projectedPointsInWeekForPlayer(playerId: string,week: number,data: LeagueData): Promise<number> {
    let projectedPoints: number = 0;
    const apiUrl = `https://api.sleeper.com/projections/nfl/player/${playerId}?season_type=regular&season=${data.season}&week=${week}`;
  
    try {
      const response = await fetch(apiUrl);
      if (!response.ok) {
        console.error(`Failed to fetch player stats: ${response.statusText}`);
        return 0;
      }
  
      const playerYearStats: PlayerYearStats = await response.json();
  
      for (const stat of Object.keys(playerYearStats.stats) as Array<keyof typeof playerYearStats.stats>) {
        const value = playerYearStats.stats[stat];
        if (stat in data.scoring_settings) {
          projectedPoints += value * (data.scoring_settings[stat] || 0);
        }
      }
      return projectedPoints;
    } catch (error) {
        console.error(`Error fetching player projections: ${apiUrl}`);
      return 0;
    }
  }