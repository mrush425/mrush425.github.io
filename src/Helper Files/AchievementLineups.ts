import { Achievement, AchievementEvent, AchievementTier } from "../Interfaces/Achievement";
import LeagueData from "../Interfaces/LeagueData";
import Matchup from "../Interfaces/Matchup";
import playerData from "../Data/players.json";
import playoffData from "../Data/playoffs.json";
import yearData from "../Data/yearData.json";
import { userHasPlayoffBye } from "./HelperMethods";

type Position = "QB" | "RB" | "WR" | "TE" | "K" | "DEF";

interface PlayerMetadata {
  position?: string | null;
  fantasy_positions?: string[] | null;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  metadata?: { rookie_year?: string | number } | null;
}

interface Starter {
  id: string | null;
  slot?: string;
  index: number;
  score?: number;
  position?: Position;
  rookieYear?: string;
  eligiblePositions: Position[];
}

interface BenchPlayer {
  id: string;
  score?: number;
  position?: Position;
  eligiblePositions: Position[];
  name: string;
}

interface WeekContext {
  league: LeagueData;
  matchup: Matchup;
  opponent?: Matchup;
  year: number;
  week: number;
  starters: Starter[];
  bench: BenchPlayer[];
  slotsAligned: boolean;
  teamTotal?: number;
  starterTotal?: number;
  starterScoresComplete: boolean;
  benchScoresComplete: boolean;
  benchMetadataComplete: boolean;
  positionsComplete: boolean;
  matchupPlayersKnown: boolean;
  benchEligibilityReliable: boolean;
  benchSummaryReliable: boolean;
  snapshotReserveIds: Set<string>;
}

interface CardState {
  achievement: Achievement;
  unavailableReasons: Set<string>;
  unevaluatedWeeks: Set<string>;
  eventIndexes: Map<string, number>;
}

const VALID_POSITIONS: Position[] = ["QB", "RB", "WR", "TE", "K", "DEF"];
const POSITION_THRESHOLDS: Record<Position, number[]> = {
  QB: [35, 40, 45, 50], RB: [35, 40, 45, 50], WR: [35, 40, 45, 50],
  TE: [25, 30, 35, 40], DEF: [20, 25, 30, 35], K: [15, 20, 25, 30],
};
const DUO_THRESHOLDS = [25, 30, 35, 40];
const ROOKIE_THRESHOLDS = [25, 30, 35, 40];
const CARRY_THRESHOLDS = [0.2, 0.3, 0.4, 0.5];
const BENCH_SLOTS = new Set(["BN", "TAXI", "IR", "RESERVE", "PUP", "NA"]);
const SLOT_ELIGIBILITY: Record<string, Position[]> = {
  FLEX: ["RB", "WR", "TE"],
  W_R_T: ["RB", "WR", "TE"],
  WRRB_FLEX: ["RB", "WR"],
  REC_FLEX: ["WR", "TE"],
  WR_TE_FLEX: ["WR", "TE"],
  SUPER_FLEX: ["QB", "RB", "WR", "TE"],
  SUPERFLEX: ["QB", "RB", "WR", "TE"],
  QB_RB_WR_TE_FLEX: ["QB", "RB", "WR", "TE"],
};

const metadataById = playerData as Record<string, PlayerMetadata>;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizePosition(value: unknown): Position | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toUpperCase();
  return VALID_POSITIONS.indexOf(normalized as Position) >= 0
    ? normalized as Position
    : undefined;
}

function getPlayerMetadata(id: string): {
  position?: Position;
  rookieYear?: string;
  eligiblePositions: Position[];
  name: string;
} {
  const player = metadataById[id];
  if (!player) {
    const defenseId = id.toUpperCase();
    if (defenseId.length >= 2 && defenseId.length <= 3) {
      return { position: "DEF", eligiblePositions: ["DEF"], name: defenseId };
    }
    return { eligiblePositions: [], name: id };
  }

  const listedPositions = Array.isArray(player.fantasy_positions)
    ? player.fantasy_positions.map(normalizePosition).filter((position): position is Position => Boolean(position))
    : [];
  const primaryPosition = normalizePosition(player.position) || listedPositions[0];
  const eligiblePositions = Array.from(new Set(
    primaryPosition ? [primaryPosition, ...listedPositions] : listedPositions
  ));
  const fullName = player.full_name || [player.first_name, player.last_name].filter(Boolean).join(" ");

  return {
    position: primaryPosition,
    rookieYear: player.metadata?.rookie_year !== undefined && player.metadata.rookie_year !== null
      ? String(player.metadata.rookie_year)
      : undefined,
    eligiblePositions,
    name: fullName || id,
  };
}

function getSlotEligibility(slot: string): Position[] | undefined {
  const normalized = slot.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (VALID_POSITIONS.indexOf(normalized as Position) >= 0) {
    return [normalized as Position];
  }
  if (SLOT_ELIGIBILITY[normalized]) return SLOT_ELIGIBILITY[normalized];
  if (BENCH_SLOTS.has(normalized)) return [];
  return undefined;
}

function canPlay(player: BenchPlayer | Starter, slot: string): boolean {
  const positions = getSlotEligibility(slot);
  return Boolean(
    positions &&
    positions.length > 0 &&
    player.eligiblePositions.some((position) => positions.indexOf(position) >= 0)
  );
}

function getPlayerScore(matchup: Matchup, playerId: string, starterIndex?: number): number | undefined {
  const playerPoints = matchup.players_points as Record<string, unknown> | undefined;
  if (playerPoints && Object.prototype.hasOwnProperty.call(playerPoints, playerId)) {
    const score = playerPoints[playerId];
    if (isFiniteNumber(score)) return score;
  }

  if (starterIndex !== undefined && Array.isArray(matchup.starters_points)) {
    const starterScore = matchup.starters_points[starterIndex];
    return isFiniteNumber(starterScore) ? starterScore : undefined;
  }
  return undefined;
}

function isEmptyStarter(id: unknown): boolean {
  return id === "" || id === "0" || id === null;
}

function getActiveSlots(positions: string[] | undefined): string[] | undefined {
  if (!Array.isArray(positions) || positions.length === 0) return undefined;
  const activeSlots: string[] = [];
  for (const slot of positions) {
    if (typeof slot !== "string") return undefined;
    const normalized = slot.trim().toUpperCase();
    if (BENCH_SLOTS.has(normalized)) continue;
    if (getSlotEligibility(normalized) === undefined) return undefined;
    activeSlots.push(normalized);
  }
  return activeSlots;
}

function getGameOpponent(matchups: Matchup[], matchup: Matchup): Matchup | undefined {
  if (matchup.matchup_id === undefined || matchup.matchup_id === null) return undefined;
  const matching = matchups.filter((candidate) =>
    candidate.matchup_id === matchup.matchup_id
  );
  if (
    matching.length !== 2 ||
    matching[0].roster_id === matching[1].roster_id
  ) return undefined;
  return matching[0].roster_id === matchup.roster_id ? matching[1] : matching[0];
}

function isCompletedWeek(league: LeagueData, week: number): boolean {
  if (!Number.isInteger(week) || week < 1) return false;

  const playoffStart = league.settings?.playoff_week_start;
  if (isFiniteNumber(playoffStart) && week > playoffStart + 2) return false;

  const season = Number(league.season);
  const stateSeason = Number(league.nflSeasonInfo?.season);
  const currentWeek = league.nflSeasonInfo?.week;
  const seasonIsComplete = league.status === "complete";
  if (!Number.isFinite(season)) return false;
  if (Number.isFinite(stateSeason) && stateSeason < season) return false;
  if (seasonIsComplete || (Number.isFinite(stateSeason) && stateSeason > season)) return true;
  if (!Number.isFinite(stateSeason) || stateSeason < season) return false;
  return isFiniteNumber(currentWeek) && week < currentWeek;
}

function buildContext(
  league: LeagueData,
  week: number,
  matchup: Matchup,
  weekMatchups: Matchup[],
  roster: LeagueData["rosters"][number]
): WeekContext {
  const rosterId = roster.roster_id;
  const activeSlots = getActiveSlots(league.roster_positions);
  const starters = Array.isArray(matchup.starters) ? matchup.starters : [];
  const slotsAligned = Boolean(activeSlots && activeSlots.length === starters.length);
  const starterEntries: Starter[] = starters.map((rawId, index) => {
    const empty = isEmptyStarter(rawId);
    const id = empty ? null : String(rawId);
    const metadata = id ? getPlayerMetadata(id) : undefined;
    return {
      id,
      slot: slotsAligned ? activeSlots![index] : undefined,
      index,
      score: id ? getPlayerScore(matchup, id, index) : 0,
      position: metadata?.position,
      rookieYear: metadata?.rookieYear,
      eligiblePositions: metadata?.eligiblePositions || [],
    };
  });

  const startersSet = new Set(starterEntries.map((starter) => starter.id).filter(Boolean) as string[]);
  const matchupPlayers = Array.isArray(matchup.players)
    ? Array.from(new Set(matchup.players.map(String)))
    : [];
  const bench = matchupPlayers
    .filter((id) => !startersSet.has(id) && id !== "0" && id !== "")
    .map((id) => {
      const metadata = getPlayerMetadata(id);
      return {
        id,
        score: getPlayerScore(matchup, id),
        position: metadata.position,
        eligiblePositions: metadata.eligiblePositions,
        name: metadata.name,
      };
    });

  const starterScoresComplete = starterEntries.every((starter) => isFiniteNumber(starter.score));
  const positionsComplete = starterEntries.every((starter) =>
    starter.id === null || Boolean(starter.position)
  );
  const benchScoresComplete = Array.isArray(matchup.players) &&
    bench.every((player) => isFiniteNumber(player.score));
  const benchMetadataComplete = Array.isArray(matchup.players) &&
    bench.every((player) => player.eligiblePositions.length > 0);
  const reservePlayers = (roster as unknown as { reserve?: string[] | null }).reserve;
  const taxiPlayers = (roster as unknown as { taxi?: string[] | null }).taxi;
  const reserveAndTaxiListsKnown =
    (reservePlayers === null || (Array.isArray(reservePlayers) && reservePlayers.length === 0)) &&
    (taxiPlayers === null || (Array.isArray(taxiPlayers) && taxiPlayers.length === 0));
  const snapshotReserveIds = new Set([
    ...(Array.isArray(reservePlayers) ? reservePlayers : []),
    ...(Array.isArray(taxiPlayers) ? taxiPlayers : []),
  ].map(String));
  const snapshotReservePlayers = bench.filter((player) => snapshotReserveIds.has(player.id));
  const snapshotReserveNames = snapshotReservePlayers.map((player) => player.name);
  const reservePlayerAppearsThisWeek = snapshotReserveNames.length > 0;
  const benchEligibilityReliable = reserveAndTaxiListsKnown || (
    (Array.isArray(reservePlayers) || reservePlayers === null) &&
    (Array.isArray(taxiPlayers) || taxiPlayers === null) &&
    !reservePlayerAppearsThisWeek
  );
  const benchSummaryReliable = benchEligibilityReliable || (
    (Array.isArray(reservePlayers) || reservePlayers === null) &&
    (Array.isArray(taxiPlayers) || taxiPlayers === null) &&
    snapshotReservePlayers.length > 0 && snapshotReservePlayers.every((player) => player.score === 0)
  );
  const starterTotal = starterScoresComplete
    ? starterEntries.reduce((total, starter) => total + (starter.score || 0), 0)
    : undefined;
  const officialTotal = isFiniteNumber(matchup.points) ? matchup.points : undefined;
  const teamTotal = officialTotal !== undefined ? officialTotal : starterTotal;
  const rosterMatches = weekMatchups.filter((candidate) => candidate.roster_id === rosterId);

  return {
    league,
    matchup,
    opponent: rosterMatches.length === 1 ? getGameOpponent(weekMatchups, matchup) : undefined,
    year: Number(league.season),
    week,
    starters: starterEntries,
    bench,
    slotsAligned,
    teamTotal,
    starterTotal,
    starterScoresComplete,
    benchScoresComplete,
    benchMetadataComplete,
    positionsComplete,
    matchupPlayersKnown: Array.isArray(matchup.players),
    benchEligibilityReliable,
    benchSummaryReliable,
    snapshotReserveIds,
  };
}

function formatPoints(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}

function recordedLeague(context: WeekContext): boolean {
  return yearData.some((entry) => entry.year === context.year &&
    entry.data.some((item) => item.sleeper_id === context.league.league_id));
}

function isRecordedBye(context: WeekContext): boolean {
  const { league, matchup, week } = context;
  const rosters = league.rosters.filter((item) => item.roster_id === matchup.roster_id);
  return matchup.matchup_id == null && week === league.settings?.playoff_week_start &&
    league.rosters.length === 12 && rosters.length === 1 && recordedLeague(context) &&
    league.rosters.every((roster) => roster.settings &&
      [roster.settings.wins, roster.settings.fpts, roster.settings.fpts_decimal].every(isFiniteNumber)) &&
    userHasPlayoffBye(rosters[0].owner_id, league);
}

function getOutcomePoints(context: WeekContext): { ours: number; theirs: number } | undefined {
  const { league, matchup, year, week } = context;
  if (context.opponent && isFiniteNumber(matchup.points) && isFiniteNumber(context.opponent.points)) {
    return { ours: matchup.points, theirs: context.opponent.points };
  }
  if (matchup.matchup_id != null || week !== league.settings?.playoff_week_start + 2 || !recordedLeague(context)) return undefined;
  const roster = league.rosters.filter((item) => item.roster_id === matchup.roster_id);
  if (roster.length !== 1) return undefined;
  const entries = playoffData.find((entry) => entry.year === year)?.data.filter((entry) => entry.week === week) || [];
  const ours = entries.filter((entry) => entry.user_id === roster[0].owner_id && entry.matchupId >= 25 && entry.matchupId <= 36);
  if (ours.length !== 1) return undefined;
  const id = ours[0].matchupId;
  const opponents = entries.filter((entry) => entry.matchupId === (id % 2 ? id + 1 : id - 1));
  if (opponents.length !== 1 || opponents[0].user_id === roster[0].owner_id) return undefined;
  const opponentRosters = league.rosters.filter((item) => item.owner_id === opponents[0].user_id);
  if (opponentRosters.length !== 1) return undefined;
  const weeks = [29, 30, 35, 36].includes(id) ? [week - 1, week] : [week];
  let ourTotal = 0;
  let opponentTotal = 0;
  for (const gameWeek of weeks) {
    const blocks = league.matchupInfo.filter((entry) => entry.week === gameWeek);
    if (blocks.length !== 1 || !Array.isArray(blocks[0].matchups)) return undefined;
    const ourRows = blocks[0].matchups.filter((row) => row.roster_id === matchup.roster_id);
    const theirRows = blocks[0].matchups.filter((row) => row.roster_id === opponentRosters[0].roster_id);
    if (ourRows.length !== 1 || theirRows.length !== 1 ||
        ourRows[0].custom_points != null || theirRows[0].custom_points != null ||
        !isFiniteNumber(ourRows[0].points) || !isFiniteNumber(theirRows[0].points)) return undefined;
    ourTotal += ourRows[0].points;
    opponentTotal += theirRows[0].points;
  }
  return { ours: ourTotal, theirs: opponentTotal };
}

function createCard(
  id: string,
  name: string,
  emoji: string,
  category: string,
  description: string,
  requirements: string[]
): CardState {
  const medalLabels = requirements.length === 1
    ? ["Unlocked"]
    : ["Bronze", "Silver", "Gold", "Platinum"];
  const tiers: AchievementTier[] = requirements.map((requirement, index) => ({
    label: medalLabels[index] || `Tier ${index + 1}`,
    requirement,
  }));
  return {
    achievement: { id, name, emoji, category, description, tiers, events: [] },
    unavailableReasons: new Set<string>(),
    unevaluatedWeeks: new Set<string>(),
    eventIndexes: new Map<string, number>(),
  };
}

function addUnavailable(card: CardState, reason: string, context?: WeekContext): void {
  card.unavailableReasons.add(reason);
  if (context) {
    card.unevaluatedWeeks.add(`${context.year}-${context.week}`);
  }
}

function addEvent(
  card: CardState,
  context: WeekContext,
  tier: number,
  detail: string
): void {
  const key = `${context.year}-${context.week}`;
  const existingIndex = card.eventIndexes.get(key);
  if (existingIndex !== undefined) {
    const existing = card.achievement.events[existingIndex];
    if (tier > existing.tier) {
      card.achievement.events[existingIndex] = { tier, year: context.year, week: context.week, detail };
    } else if (tier === existing.tier && existing.detail.indexOf(detail) < 0) {
      existing.detail += `; ${detail}`;
    }
    return;
  }
  const event: AchievementEvent = { tier, year: context.year, week: context.week, detail };
  card.eventIndexes.set(key, card.achievement.events.length);
  card.achievement.events.push(event);
}

function addBestTierEvent(
  card: CardState,
  context: WeekContext,
  thresholds: number[],
  value: number,
  detail: string,
  inclusive = false
): void {
  let tier = -1;
  thresholds.forEach((threshold, index) => {
    const satisfied = inclusive ? value >= threshold : value > threshold;
    if (satisfied) tier = index;
  });
  if (tier >= 0) addEvent(card, context, tier, detail);
}

function countAtThreshold(values: number[], threshold: number, inclusive = false): number {
  return values.filter((value) => inclusive ? value >= threshold : value > threshold).length;
}

function evaluateScoreOnlyStarterAchievements(
  context: WeekContext,
  cards: Map<string, CardState>,
  starters: Starter[],
  scores: number[]
): void {
  const getCard = (id: string) => cards.get(id)!;
  const positiveTeamTotal = context.teamTotal !== undefined && context.teamTotal > 0
    ? context.teamTotal
    : undefined;
  if (positiveTeamTotal !== undefined) {
    const bestShare = Math.max(...scores.map((score) => score / positiveTeamTotal));
    const carrier = starters.find((starter) => (starter.score as number) / positiveTeamTotal === bestShare);
    if (carrier) {
      addBestTierEvent(
        getCard("carry-job"),
        context,
        CARRY_THRESHOLDS,
        bestShare,
        `${getPlayerMetadata(carrier.id!).name} scored ${formatPoints(carrier.score as number)} of ${formatPoints(positiveTeamTotal)} team points (${formatPoints(bestShare * 100)}%)`,
        true
      );
    }
  } else if (context.teamTotal === undefined) {
    addUnavailable(getCard("carry-job"), "Team points must be known and positive to calculate a scoring share.", context);
  }

  const duoThresholds = DUO_THRESHOLDS;
  const duoTier = duoThresholds.reduce((tier, threshold, index) =>
    countAtThreshold(scores, threshold) >= 2 ? index : tier, -1);
  if (duoTier >= 0) {
    const threshold = duoThresholds[duoTier];
    const players = starters
      .filter((starter) => (starter.score as number) > threshold)
      .map((starter) => `${getPlayerMetadata(starter.id!).name} (${formatPoints(starter.score as number)})`);
    addEvent(getCard("dynamic-duo"), context, duoTier, `${players.join(", ")} each exceeded ${threshold} points`);
  }

  const monsterThresholds = [20, 25, 30, 35];
  const monsterTier = monsterThresholds.reduce((tier, threshold, index) =>
    countAtThreshold(scores, threshold) >= 3 ? index : tier, -1);
  if (monsterTier >= 0) {
    const threshold = monsterThresholds[monsterTier];
    const players = starters
      .filter((starter) => (starter.score as number) > threshold)
      .map((starter) => `${getPlayerMetadata(starter.id!).name} (${formatPoints(starter.score as number)})`);
    addEvent(getCard("three-headed-monster"), context, monsterTier, `${players.join(", ")} each exceeded ${threshold} points`);
  }
}

function bestLineupTotal(context: WeekContext): number | undefined {
  const slots = getActiveSlots(context.league.roster_positions);
  if (!slots || slots.length === 0 || slots.length > 16 || !context.slotsAligned) return undefined;
  if (!context.matchupPlayersKnown || !context.benchScoresComplete || !context.benchMetadataComplete) {
    return undefined;
  }

  const playersById = new Map<string, BenchPlayer | Starter>();
  for (const starter of context.starters) {
    if (starter.id) {
      playersById.set(starter.id, {
        id: starter.id,
        score: starter.score,
        position: starter.position,
        eligiblePositions: starter.eligiblePositions,
        name: getPlayerMetadata(starter.id).name,
      });
    }
  }
  for (const player of context.bench) playersById.set(player.id, player);

  const candidates = Array.from(playersById.values());
  for (const player of candidates) {
    if (player.eligiblePositions.length === 0) return undefined;
    const canFillASlot = slots.some((slot) => canPlay(player, slot));
    if (canFillASlot && !isFiniteNumber(player.score)) return undefined;
  }

  let states = new Map<number, number>();
  states.set(0, 0);
  for (const player of candidates) {
    const nextStates = new Map<number, number>(states);
    states.forEach((total, mask) => {
      slots.forEach((slot, slotIndex) => {
        const slotBit = 1 << slotIndex;
        if ((mask & slotBit) !== 0 || !canPlay(player, slot)) return;
        const nextMask = mask | slotBit;
        const nextTotal = total + (player.score as number);
        const priorTotal = nextStates.get(nextMask);
        if (priorTotal === undefined || nextTotal > priorTotal) nextStates.set(nextMask, nextTotal);
      });
    });
    states = nextStates;
  }

  return states.get((1 << slots.length) - 1);
}

function buildCards(): Map<string, CardState> {
  const cards = new Map<string, CardState>();
  const add = (card: CardState) => cards.set(card.achievement.id, card);
  const positionDescriptions = "Position is read from the bundled current player metadata; historical position changes are not represented.";

  ([
    ["RB", "🏃"], ["WR", "🙌"], ["QB", "🎯"],
    ["TE", "🧤"], ["DEF", "🛡️"], ["K", "🦵"],
  ] as Array<[Position, string]>).forEach(([position, emoji]) => {
    add(createCard(
      `starter-${position.toLowerCase()}-explosion`,
      `${position} Explosion`,
      emoji,
      "Starter",
      `Starter ${position} scored a big week. ${positionDescriptions}`,
      POSITION_THRESHOLDS[position].map((threshold) => `Over ${threshold} points`)
    ));
    add(createCard(
      `negative-${position.toLowerCase()}`,
      `Negative ${position}`,
      "📉",
      "Starter",
      `A starting ${position} finished below zero. ${positionDescriptions}`,
      ["Below 0 points"]
    ));
  });

  add(createCard("carry-job", "Carry Job", "🧳", "Starter", "One starter supplied a huge share of the team's points.", CARRY_THRESHOLDS.map(n => `At least ${Math.round(n * 100)}% of team points`)));
  add(createCard("dynamic-duo", "Dynamic Duo", "🦸‍♂️", "Starter", "Two starters both cleared the scoring mark.", DUO_THRESHOLDS.map(n => `2 starters over ${n} points`)));
  add(createCard("three-headed-monster", "Three-Headed Monster", "🐲", "Starter", "Three starters all delivered major scores.", [20, 25, 30, 35].map(n => `3 starters over ${n} points`)));
  add(createCard("rookie-sensation", "Rookie Sensation", "🌟", "Starter", "A rookie scored a major week in the season matching their rookie-year metadata.", ROOKIE_THRESHOLDS.map(n => `Rookie starter over ${n} points`)));
  add(createCard("goose-egg", "Goose Egg", "🥚", "Starter", "An occupied starting slot scored exactly zero.", ["A starter scored exactly 0 points"]));
  add(createCard("kicker-carried", "Kicker Carried", "🦵", "Starter", "Your starting kicker was your team's highest-scoring starter, including ties. " + positionDescriptions, ["K tied for or had the highest starter score"]));
  add(createCard("defense-wins-championships", "Defense Wins Championships", "🏆", "Starter", "Your starting defense was your team's highest-scoring starter, including ties. " + positionDescriptions, ["DEF tied for or had the highest starter score"]));
  add(createCard("running-wild", "Running Wild", "🏃‍♂️", "Starter", "Two starting running backs both had big games. " + positionDescriptions, [20, 25, 30, 35].map(n => `2 RBs over ${n} points`)));
  add(createCard("receiving-corps", "Receiving Corps", "📡", "Starter", "Two starting receivers both had big games. " + positionDescriptions, [20, 25, 30, 35].map(n => `2 WRs over ${n} points`)));
  add(createCard("all-by-myself", "All by Myself", "🧍", "Starter", "Won with exactly one starter scoring over 20 points.", ["Win with exactly one starter over 20 points"]));
  add(createCard("benchwarmer-all-star", "Benchwarmer All-Star", "⭐", "Bench", "A bench player posted a standout score.", [25, 30, 35, 40].map(n => `Bench player over ${n} points`)));
  add(createCard("bench-bomb", "Bench Bomb", "💣", "Bench", "Multiple bench players had huge scores.", [20, 25, 30, 35].map(n => `2 bench players over ${n} points`)));
  add(createCard("shouldve-started-him", "Should've Started Him", "😬", "Bench", "A single position-eligible bench swap would have turned a loss into a win. " + positionDescriptions, ["One valid swap flips a loss to a win"]));
  add(createCard("wrong-button", "Wrong Button", "🔘", "Bench", "An eligible bench player beat a starter's score by a wide margin. " + positionDescriptions, [15, 20, 25, 30].map(n => `Bench player outscored starter by over ${n}`)));
  add(createCard("bench-mob", "Bench Mob", "🪑", "Bench", "Your bench combined for a monster total.", [70, 80, 90, 100].map(n => `Bench over ${n} points`)));
  add(createCard("full-house", "Full House", "🏠", "Bench", "Your starters and eligible bench combined for a big week.", [200, 220, 240, 250].map(n => `Roster over ${n} points`)));
  add(createCard("wrong-team", "Wrong Team", "🔄", "Bench", "Your bench outscored your starting lineup.", ["Bench outscored starters", "By over 5 points", "By over 10 points", "By over 20 points"]));
  add(createCard("lineup-genius", "Lineup Genius", "🧠", "Lineup", "Started the highest-scoring valid lineup available from the weekly roster. " + positionDescriptions, ["Optimal valid lineup"]));
  return cards;
}

function evaluateContext(context: WeekContext, cards: Map<string, CardState>, firstScoredSeason: Map<string, number>): void {
  const occupiedStarters = context.starters.filter((starter) => starter.id !== null);
  const allStarterScores = occupiedStarters.every((starter) => isFiniteNumber(starter.score));
  const allStarterPositions = occupiedStarters.every((starter) => Boolean(starter.position));
  const allStarterData = allStarterScores && allStarterPositions;
  const starterValues = occupiedStarters
    .filter((starter) => isFiniteNumber(starter.score))
    .map((starter) => starter.score as number);
  const outcomePoints = getOutcomePoints(context);
  const outcome = outcomePoints
    ? outcomePoints.ours > outcomePoints.theirs ? "win" : outcomePoints.ours < outcomePoints.theirs ? "loss" : "tie"
    : undefined;
  const bye = isRecordedBye(context);
  if (bye && context.starters.length > 0 && context.starters.every((starter) => starter.id === null)) return;
  const canBeLoss = !bye && outcome !== "win" && outcome !== "tie";
  const benchBadgeRelevant = (id: string) => id !== "shouldve-started-him" || canBeLoss;
  const certainBench = context.bench.filter((player) => !context.snapshotReserveIds.has(player.id));
  const zeroSnapshotOnly = !context.benchEligibilityReliable && context.benchSummaryReliable;
  const swapsReliable = context.benchEligibilityReliable || (
    zeroSnapshotOnly && context.slotsAligned && context.starterScoresComplete && context.benchMetadataComplete &&
    context.bench.filter((player) => context.snapshotReserveIds.has(player.id)).every((player) =>
      context.starters.every((starter) =>
        starter.id === null || !starter.slot || !canPlay(player, starter.slot) || (starter.score as number) >= 0
      )
    )
  );
  const withoutUncertainBench = { ...context, bench: certainBench };
  const bestWithUncertain = zeroSnapshotOnly ? bestLineupTotal(context) : undefined;
  const bestWithoutUncertain = zeroSnapshotOnly ? bestLineupTotal(withoutUncertainBench) : undefined;
  const optimalReliable = context.benchEligibilityReliable || (
    bestWithUncertain !== undefined && bestWithoutUncertain !== undefined &&
    Math.abs(bestWithUncertain - bestWithoutUncertain) < 0.000001
  );
  const getCard = (id: string) => cards.get(id)!;
  const markUnavailable = (card: CardState, reason: string) => addUnavailable(card, reason, context);

  if (context.matchup.custom_points !== null && context.matchup.custom_points !== undefined) {
    cards.forEach((card) => addUnavailable(
      card,
      "This matchup has custom point overrides whose per-player effect cannot be verified; no score-based achievement is inferred.",
      context
    ));
    return;
  }

  const rookiePlayers = occupiedStarters.filter((starter) =>
    starter.position !== "DEF" && (Boolean(starter.rookieYear) || (firstScoredSeason.get(starter.id!) ?? context.year) >= context.year)
  );
  const unknownRookies = rookiePlayers.filter((starter) =>
    !starter.rookieYear && (!isFiniteNumber(starter.score) || starter.score > ROOKIE_THRESHOLDS[0])
  );
  if (unknownRookies.length) {
    markUnavailable(
      getCard("rookie-sensation"),
      "Bundled rookie-year metadata is missing for one or more potentially qualifying starters."
    );
  }
  const rookieScoresMissing = rookiePlayers.filter((starter) =>
    !isFiniteNumber(starter.score) && (!starter.rookieYear || starter.rookieYear === String(context.year))
  );
  if (rookieScoresMissing.length) {
    markUnavailable(
      getCard("rookie-sensation"),
      "One or more potentially qualifying rookie starter scores are missing."
    );
  }
  const qualifyingRookies = rookiePlayers.filter((starter) =>
      starter.rookieYear === String(context.year) &&
      isFiniteNumber(starter.score) &&
      starter.score > ROOKIE_THRESHOLDS[0]
  );
  if (qualifyingRookies.length > 0) {
      const thresholds = ROOKIE_THRESHOLDS;
      const topTier = thresholds.reduce((tier, threshold, index) =>
        qualifyingRookies.some((starter) => (starter.score as number) > threshold) ? index : tier, -1);
      const threshold = thresholds[topTier];
      const evidence = qualifyingRookies
        .filter((starter) => (starter.score as number) > threshold)
        .map((starter) => `${getPlayerMetadata(starter.id!).name} (rookie year ${starter.rookieYear}) scored ${formatPoints(starter.score as number)} points`);
      addEvent(getCard("rookie-sensation"), context, topTier, evidence.join(", "));
  }

  if (context.starterScoresComplete) {
    evaluateScoreOnlyStarterAchievements(context, cards, occupiedStarters, starterValues);
  }

  if (!context.positionsComplete) {
    for (const position of VALID_POSITIONS) {
      markUnavailable(getCard(`starter-${position.toLowerCase()}-explosion`), "Some starter positions are missing from the bundled player metadata; affected weeks cannot be classified safely.");
      markUnavailable(getCard(`negative-${position.toLowerCase()}`), "Some starter positions are missing from the bundled player metadata; affected weeks cannot be classified safely.");
    }
    ["running-wild", "receiving-corps", "kicker-carried", "defense-wins-championships"].forEach((id) => {
      markUnavailable(getCard(id), "Some starter positions are missing from the bundled player metadata; affected weeks cannot be classified safely.");
    });
  }
  if (!context.starterScoresComplete) {
    ["carry-job", "dynamic-duo", "three-headed-monster", "goose-egg", "kicker-carried", "defense-wins-championships", "all-by-myself", "shouldve-started-him", "wrong-button", "wrong-team", "full-house", "lineup-genius"].filter((id) =>
      benchBadgeRelevant(id) && (id !== "all-by-myself" || starterValues.filter((score) => score > 20).length <= 1)
    ).forEach((id) => {
      markUnavailable(getCard(id), "One or more starter scores are missing; incomplete lineup totals are not treated as zero.");
    });
    for (const position of VALID_POSITIONS) {
      markUnavailable(getCard(`starter-${position.toLowerCase()}-explosion`), "One or more starter scores are missing; affected position achievements cannot be tiered safely.");
      markUnavailable(getCard(`negative-${position.toLowerCase()}`), "One or more starter scores are missing; affected position achievements cannot be calculated safely.");
    }
  }
  if (!bye && outcome === undefined) {
    const reason = "A verified two-team matchup and both final scores are required to determine the result. Sleeper may omit the opponent for a playoff bye or an unpaired consolation game.";
    const over20 = starterValues.filter((score) => score > 20).length;
    const couldBeAllByMyself = over20 <= 1 && (!context.starterScoresComplete || over20 === 1);
    const affected = [
      ...(couldBeAllByMyself ? ["all-by-myself"] : []),
      "shouldve-started-him",
    ];
    affected.forEach((id) => {
      markUnavailable(getCard(id), reason);
    });
  }

  if (allStarterData) {
    const positionGroups = new Map<Position, Starter[]>();
    VALID_POSITIONS.forEach((position) => positionGroups.set(position, []));
    occupiedStarters.forEach((starter) => positionGroups.get(starter.position!)!.push(starter));

    for (const position of VALID_POSITIONS) {
      const starters = positionGroups.get(position)!;
      const pointThresholds = POSITION_THRESHOLDS[position];
      const positiveCard = getCard(`starter-${position.toLowerCase()}-explosion`);
      const positiveCandidates = starters.map((starter) => ({
        score: starter.score as number,
        name: getPlayerMetadata(starter.id!).name,
      }));
      const highestPositionTier = Math.max(...positiveCandidates.map((candidate) => {
        let tier = -1;
        pointThresholds.forEach((threshold, index) => {
          if (candidate.score > threshold) tier = index;
        });
        return tier;
      }));
      if (highestPositionTier >= 0) {
        const relevant = positiveCandidates.filter((candidate) => {
          const tier = pointThresholds.reduce((best, threshold, index) =>
            candidate.score > threshold ? index : best, -1
          );
          return tier === highestPositionTier;
        });
        addEvent(
          positiveCard,
          context,
          highestPositionTier,
          relevant.map((candidate) => `${candidate.name} (${formatPoints(candidate.score)} pts)`).join(", ")
        );
      }

      const negative = starters.filter((starter) => (starter.score as number) < 0);
      negative.forEach((starter) => {
        const score = starter.score as number;
        addEvent(getCard(`negative-${position.toLowerCase()}`), context, 0,
          `${getPlayerMetadata(starter.id!).name} scored ${formatPoints(score)} points`);
      });
    }

    const positionTargets: Array<{ position: Position; id: string }> = [
      { position: "K", id: "kicker-carried" },
      { position: "DEF", id: "defense-wins-championships" },
    ];
    for (const target of positionTargets) {
      const positionPlayers = positionGroups.get(target.position)!;
      if (positionPlayers.length > 0) {
        const player = positionPlayers.reduce((best, current) =>
          (current.score as number) > (best.score as number) ? current : best
        );
        if ((player.score as number) >= Math.max(...starterValues)) {
          addEvent(
            getCard(target.id),
            context,
            0,
            `${getPlayerMetadata(player.id!).name} scored ${formatPoints(player.score as number)} points, the highest starter score`
          );
        }
      }
    }

    const rbScores = positionGroups.get("RB")!.map((starter) => starter.score as number);
    const positionPairThresholds = [20, 25, 30, 35];
    const rbCounts = positionPairThresholds.map((threshold) => countAtThreshold(rbScores, threshold));
    if (rbCounts[0] >= 2) {
      const tier = rbCounts.reduce((best, count, index) => count >= 2 ? index : best, -1);
      const threshold = positionPairThresholds[tier];
      const players = positionGroups.get("RB")!
        .filter((starter) => (starter.score as number) > threshold)
        .map((starter) => `${getPlayerMetadata(starter.id!).name} (${formatPoints(starter.score as number)})`);
      addEvent(getCard("running-wild"), context, tier, `${players.join(", ")} each exceeded ${threshold} points`);
    }
    const wrScores = positionGroups.get("WR")!.map((starter) => starter.score as number);
    const wrCounts = positionPairThresholds.map((threshold) => countAtThreshold(wrScores, threshold));
    if (wrCounts[0] >= 2) {
      const tier = wrCounts.reduce((best, count, index) => count >= 2 ? index : best, -1);
      const threshold = positionPairThresholds[tier];
      const players = positionGroups.get("WR")!
        .filter((starter) => (starter.score as number) > threshold)
        .map((starter) => `${getPlayerMetadata(starter.id!).name} (${formatPoints(starter.score as number)})`);
      addEvent(getCard("receiving-corps"), context, tier, `${players.join(", ")} each exceeded ${threshold} points`);
    }
  }

  if (occupiedStarters.some((starter) => starter.score === 0)) {
    occupiedStarters.filter((starter) => starter.score === 0).forEach((starter) => {
      addEvent(getCard("goose-egg"), context, 0, `${getPlayerMetadata(starter.id!).name} scored exactly 0 points`);
    });
  }
  if (outcome === "win" && context.starterScoresComplete) {
    const over20Count = starterValues.filter((value) => value > 20).length;
    if (over20Count === 1) {
      const onlyStarter = occupiedStarters.find((starter) => (starter.score as number) > 20)!;
      addEvent(getCard("all-by-myself"), context, 0, `${getPlayerMetadata(onlyStarter.id!).name} was the only starter over 20 points`);
    }
  }

  const slotsKnown = context.slotsAligned && context.starters.every((starter) =>
    starter.id === null || Boolean(starter.slot)
  );
  if (!slotsKnown) {
    ["shouldve-started-him", "wrong-button", "lineup-genius"].filter(benchBadgeRelevant).forEach((id) => {
      markUnavailable(getCard(id), "The week's starter list cannot be mapped confidently to the season's configured lineup slots.");
    });
  }
  if (!context.matchupPlayersKnown) {
    ["benchwarmer-all-star", "bench-bomb", "shouldve-started-him", "wrong-button", "bench-mob", "wrong-team", "full-house", "lineup-genius"].filter(benchBadgeRelevant).forEach((id) => {
      markUnavailable(getCard(id), "The matchup does not include that week's rostered player list.");
    });
  } else if (!context.benchScoresComplete) {
    ["benchwarmer-all-star", "bench-bomb", "shouldve-started-him", "wrong-button", "bench-mob", "wrong-team", "full-house", "lineup-genius"].filter(benchBadgeRelevant).forEach((id) => {
      markUnavailable(getCard(id), "One or more bench scores are missing; missing scores are not assumed to be zero.");
    });
  }
  if (!context.benchEligibilityReliable) {
    ["benchwarmer-all-star", "bench-bomb", "shouldve-started-him", "wrong-button", "bench-mob", "wrong-team", "full-house", "lineup-genius"].filter((id) =>
      benchBadgeRelevant(id) && (
        ["benchwarmer-all-star", "bench-bomb", "bench-mob", "wrong-team", "full-house"].includes(id) ? !context.benchSummaryReliable :
          ["shouldve-started-him", "wrong-button"].includes(id) ? !swapsReliable : !optimalReliable
      )
    ).forEach((id) => {
      markUnavailable(getCard(id), "Historical reserve/taxi eligibility is not available for this roster; non-starters cannot all be assumed to have been valid lineup options.");
    });
  }
  if (context.matchupPlayersKnown && !context.benchMetadataComplete) {
    ["shouldve-started-him", "wrong-button", "lineup-genius"].filter(benchBadgeRelevant).forEach((id) => {
      markUnavailable(getCard(id), "A bench player's position is missing from bundled metadata, so lineup eligibility cannot be verified.");
    });
  }

  if (context.matchupPlayersKnown && context.benchSummaryReliable && context.benchScoresComplete) {
    const benchValues = context.bench.map((player) => player.score as number);
    const topBench = context.bench.slice().sort((a, b) => (b.score as number) - (a.score as number))[0];
    if (topBench) {
      addBestTierEvent(
        getCard("benchwarmer-all-star"),
        context,
        [25, 30, 35, 40],
        topBench.score as number,
        `${topBench.name} scored ${formatPoints(topBench.score as number)} points on the bench`
      );
    }
    const benchThresholds = [20, 25, 30, 35];
    const benchCounts = benchThresholds.map((threshold) => countAtThreshold(benchValues, threshold));
    if (benchCounts[0] >= 2) {
      const tier = benchCounts.reduce((best, count, index) => count >= 2 ? index : best, -1);
      const threshold = benchThresholds[tier];
      const players = context.bench
        .filter((player) => (player.score as number) > threshold)
        .map((player) => `${player.name} (${formatPoints(player.score as number)})`);
      addEvent(getCard("bench-bomb"), context, tier, `${players.join(", ")} each exceeded ${threshold} points`);
    }
    const benchTotal = benchValues.reduce((total, score) => total + score, 0);
    addBestTierEvent(getCard("bench-mob"), context, [70, 80, 90, 100], benchTotal, `Bench combined for ${formatPoints(benchTotal)} points`);
    if (context.starterTotal !== undefined) {
      addBestTierEvent(getCard("full-house"), context, [200, 220, 240, 250], context.starterTotal + benchTotal,
        `Starters scored ${formatPoints(context.starterTotal)} and bench scored ${formatPoints(benchTotal)} points`);
    }
    if (context.starterTotal !== undefined && benchTotal > context.starterTotal) {
      const tier = [0, 5, 10, 20].reduce((best, threshold, index) =>
        benchTotal - context.starterTotal! > threshold ? index : best, -1);
      addEvent(getCard("wrong-team"), context, tier, `Bench scored ${formatPoints(benchTotal)}; starters scored ${formatPoints(context.starterTotal)}`);
    } else if (context.starterTotal === undefined) {
      markUnavailable(getCard("wrong-team"), "All starter scores are required to compare bench and lineup totals.");
    }

    if (swapsReliable && slotsKnown && context.benchMetadataComplete && context.benchScoresComplete) {
      const occupiedSwaps: Array<{ bench: BenchPlayer; starter: Starter; delta: number }> = [];
      const eligibleBench = context.benchEligibilityReliable ? context.bench : certainBench;
      for (const benchPlayer of eligibleBench) {
        if (!isFiniteNumber(benchPlayer.score)) continue;
        for (const starter of context.starters) {
          if (
            starter.id === null ||
            !isFiniteNumber(starter.score) ||
            !starter.slot ||
            !canPlay(benchPlayer, starter.slot)
          ) continue;
          const starterScore = starter.score;
          const delta = (benchPlayer.score as number) - starterScore;
          if (delta > 0) occupiedSwaps.push({ bench: benchPlayer, starter, delta });
        }
      }

      const bestDelta = occupiedSwaps.reduce((best, swap) => Math.max(best, swap.delta), -Infinity);
      if (context.starterScoresComplete && Number.isFinite(bestDelta)) {
        const bestSwaps = occupiedSwaps.filter((swap) => swap.delta === bestDelta);
        addBestTierEvent(
          getCard("wrong-button"),
          context,
          [15, 20, 25, 30],
          bestDelta,
          bestSwaps.map((swap) => `${swap.bench.name} (${formatPoints(swap.bench.score as number)}) over ${swap.starter.id ? getPlayerMetadata(swap.starter.id).name : "empty slot"} (${formatPoints(swap.starter.score || 0)}), +${formatPoints(swap.delta)}`).join("; ")
        );
      }

      if (outcome === "loss" && outcomePoints) {
        const winningSwap = occupiedSwaps.find((swap) =>
          outcomePoints.ours + swap.delta > outcomePoints.theirs
        );
        if (winningSwap) {
          addEvent(
            getCard("shouldve-started-him"),
            context,
            0,
            `${winningSwap.bench.name} for ${getPlayerMetadata(winningSwap.starter.id!).name} adds ${formatPoints(winningSwap.delta)} points and flips the result`
          );
        }
      }
    }
  }

  if (slotsKnown && context.starterScoresComplete && context.matchupPlayersKnown && optimalReliable && context.benchScoresComplete) {
    const lineupIsValid = context.starters.every((starter) =>
      starter.id === null || Boolean(starter.slot && canPlay(starter, starter.slot))
    );
    if (!lineupIsValid) {
      markUnavailable(getCard("lineup-genius"), "A starter's historical position does not match the recorded slot, so lineup quality cannot be compared safely.");
    } else {
      const optimalTotal = bestLineupTotal(context.benchEligibilityReliable ? context : withoutUncertainBench);
      if (optimalTotal !== undefined && context.starterTotal !== undefined) {
        const improvement = optimalTotal - context.starterTotal;
        if (improvement >= -0.01 && improvement <= 0.01) {
          addEvent(getCard("lineup-genius"), context, 0, `Started an optimal valid lineup for ${formatPoints(context.starterTotal)} points`);
        }
      } else {
        markUnavailable(getCard("lineup-genius"), "A complete, position-eligible roster with known scores is required to calculate the optimal lineup.");
      }
    }
  }
}

/**
 * Builds a user's player and lineup achievements from completed weekly Sleeper matchups.
 * The bundled player metadata is current, not a season-by-season historical snapshot.
 */
export function getLineupAchievements(data: LeagueData[], userId: string): Achievement[] {
  const cards = buildCards();
  const contexts: WeekContext[] = [];

  for (const league of Array.isArray(data) ? data : []) {
    if (!league) {
      cards.forEach((card) => addUnavailable(card, "A season record is missing from the supplied data."));
      continue;
    }
    if (!Array.isArray(league.rosters)) {
      cards.forEach((card) => addUnavailable(card, "Season roster history is unavailable."));
      continue;
    }
    const ownedRosters = league.rosters.filter((roster) => roster.owner_id === userId);
    if (ownedRosters.length !== 1) {
      if (ownedRosters.length > 1) {
        cards.forEach((card) => addUnavailable(card, "Multiple historical rosters match this user, so the correct team cannot be selected."));
      }
      continue;
    }
    if (!Array.isArray(league.matchupInfo)) {
      cards.forEach((card) => addUnavailable(card, "Season matchup history is unavailable."));
      continue;
    }
    const rosterId = ownedRosters[0].roster_id;
    for (const weekBlock of league.matchupInfo) {
      if (!weekBlock || !isCompletedWeek(league, weekBlock.week)) continue;
      if (!Array.isArray(weekBlock.matchups)) {
        const reason = "The matchup list is missing for this completed week.";
        cards.forEach((card) => {
          addUnavailable(card, reason);
          card.unevaluatedWeeks.add(`${Number(league.season)}-${weekBlock.week}`);
        });
        continue;
      }
      const teamMatchups = weekBlock.matchups.filter((matchup) => matchup.roster_id === rosterId);
      if (teamMatchups.length !== 1) {
        const reason = "The user's matchup is missing or ambiguous for this completed week.";
        cards.forEach((card) => {
          addUnavailable(card, reason);
          card.unevaluatedWeeks.add(`${Number(league.season)}-${weekBlock.week}`);
        });
        continue;
      }
      contexts.push(buildContext(league, weekBlock.week, teamMatchups[0], weekBlock.matchups, ownedRosters[0]));
    }
  }

  if (contexts.length === 0) {
    cards.forEach((card) => addUnavailable(card, "No completed, verifiable matchup data was found for this user."));
  } else {
    const firstScoredSeason = new Map<string, number>();
    (Array.isArray(data) ? data : []).forEach((league) => {
      if (!league || !Array.isArray(league.matchupInfo)) return;
      const year = Number(league.season);
      if (!Number.isInteger(year)) return;
      league.matchupInfo.forEach((block) => {
        if (!block || !isCompletedWeek(league, block.week) || !Array.isArray(block.matchups)) return;
        block.matchups.forEach((matchup) => {
          if (matchup.custom_points != null || !Array.isArray(matchup.starters)) return;
          matchup.starters.forEach((id, index) => {
            if (!id || id === "0") return;
            const score = getPlayerScore(matchup, id, index);
            if (isFiniteNumber(score) && score !== 0) {
              firstScoredSeason.set(id, Math.min(firstScoredSeason.get(id) ?? year, year));
            }
          });
        });
      });
    });
    contexts.forEach((context) => evaluateContext(context, cards, firstScoredSeason));
  }

  const skippedReasons = new Set<string>();
  const result = Array.from(cards.values()).map((card) => {
    card.achievement.events.sort((a, b) =>
      a.year === b.year ? (a.week || 0) - (b.week || 0) : a.year - b.year
    );
    if (contexts.length === 0) {
      card.achievement.unavailable = Array.from(card.unavailableReasons).join(" ");
    } else {
      const weeksInScope = new Set(contexts.map((context) => `${context.year}-${context.week}`));
      cards.forEach((otherCard) => {
        otherCard.unevaluatedWeeks.forEach((key) => weeksInScope.add(key));
      });
      const hasReliableEvaluation = Array.from(weeksInScope).some((key) => !card.unevaluatedWeeks.has(key));
      const hasEvidence = card.achievement.events.length > 0;
      if (card.unavailableReasons.size > 0 && (hasReliableEvaluation || hasEvidence)) {
        card.unavailableReasons.forEach((reason) => skippedReasons.add(reason));
      } else if (card.unavailableReasons.size > 0 || !hasReliableEvaluation) {
        card.achievement.unavailable = card.unavailableReasons.size > 0
          ? Array.from(card.unavailableReasons).join(" ")
          : "No reliable matchup data was available to evaluate this achievement.";
      }
    }
    return card.achievement;
  });
  if (skippedReasons.size) console.warn("Some lineup achievement events could not be evaluated:", Array.from(skippedReasons).join(" "));
  return result;
}

export default getLineupAchievements;
