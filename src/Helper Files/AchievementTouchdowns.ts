import { Achievement } from "../Interfaces/Achievement";
import LeagueData from "../Interfaces/LeagueData";
import playerData from "../Data/players.json";

type Stats = Record<string, unknown>;
type WeeklyStats = Record<string, Stats>;
const players = playerData as Record<string, { full_name?: string }>;

function playerName(id: string): string {
  return players[id]?.full_name || (/^[A-Z]+$/.test(id) ? `${id} defense` : `Unknown player (${id})`);
}

// This undocumented endpoint returns sparse per-game stats, not season totals.
const weeklyCache = new Map<string, Promise<WeeklyStats>>();
let activeRequests = 0;
const waiting: Array<() => void> = [];

async function acquire(): Promise<void> {
  if (activeRequests >= 4) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    activeRequests++;
  }
}

function release(): void {
  const next = waiting.shift();
  if (next) next();
  else activeRequests--;
}

function weeklyStats(year: number, week: number): Promise<WeeklyStats> {
  const key = `${year}-${week}`;
  const cached = weeklyCache.get(key);
  if (cached) return cached;

  const request = (async () => {
    await acquire();
    try {
      const response = await fetch(`https://api.sleeper.app/v1/stats/nfl/regular/${year}/${week}`);
      if (!response.ok) throw new Error(`Sleeper weekly stats request failed (HTTP ${response.status}).`);
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length) {
        throw new Error("Sleeper returned empty or invalid weekly stats.");
      }
      const compact: WeeklyStats = {};
      for (const [id, value] of Object.entries(body)) {
        if (!value || typeof value !== "object" || Array.isArray(value)) continue;
        const row = value as Stats;
        const fields = ["gp", "pass_td", "rush_td", "rec_td", "def_td", "def_st_td"];
        compact[id] = {};
        for (const field of fields) {
          if (field in row) compact[id][field] = row[field];
        }
      }
      if (!Object.keys(compact).length) throw new Error("Sleeper returned invalid weekly stats.");
      return compact;
    } finally {
      release();
    }
  })();
  weeklyCache.set(key, request);
  request.catch(() => { if (weeklyCache.get(key) === request) weeklyCache.delete(key); });
  return request;
}

function completedWeek(league: LeagueData, year: number, week: number): boolean {
  const stateYear = Number(league.nflSeasonInfo?.season);
  const stateWeek = league.nflSeasonInfo?.week;
  if (!Number.isInteger(stateYear) || stateYear < year) return false;
  if (stateYear > year) return true;
  return Number.isInteger(stateWeek) && week < stateWeek;
}

function touchdownCount(id: string, value: unknown): number | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const stats = value as Stats;
  // A sparse row without gp can represent an inactive player, not a played zero.
  if (stats.gp !== 1) return undefined;
  const defense = /^[A-Z]+$/.test(id);
  if (!defense && !/^\d+$/.test(id)) return undefined;
  // def_td and def_st_td are separate defensive and special-teams scores.
  // Other fields (e.g. misc_td, fum_rec_ez_tds, td) overlap or include offense.
  const fields = defense ? ["def_td", "def_st_td"] : ["pass_td", "rush_td", "rec_td"];
  let total = 0;
  for (const field of fields) {
    const count = stats[field];
    if (count === undefined) continue;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return undefined;
    total += count;
  }
  return total;
}

export async function getTouchdownAchievements(data: LeagueData[], userId: string): Promise<Achievement[]> {
  const cards: Achievement[] = [
    {
      id: "touchdown-avalanche", name: "Touchdown Avalanche", emoji: "🏈", category: "Weekly",
      description: "Starter-credited passing, rushing, receiving and DST touchdowns in one completed week. Empty slots contribute zero.",
      tiers: ["6 or more", "8 or more", "10 or more", "12 or more"].map((requirement, index) => ({
        label: ["Bronze", "Silver", "Gold", "Platinum"][index], requirement,
      })),
      events: [],
    },
    {
      id: "touchdown-drought", name: "Touchdown Drought", emoji: "🏜️", category: "Weekly",
      description: "Few starter-credited passing, rushing, receiving and DST touchdowns in one completed week. Empty slots contribute zero.",
      tiers: ["3 or fewer", "2 or fewer", "1 or fewer", "0"].map((requirement, index) => ({
        label: ["Bronze", "Silver", "Gold", "Platinum"][index], requirement,
      })),
      events: [],
    },
  ];

  const jobs: Array<{ year: number; week: number; starters: string[] }> = [];
  const issues: string[] = [];
  const addIssue = (year: number, week: number, reason: string) => issues.push(`${year} week ${week}: ${reason}`);
  for (const league of data) {
    const year = Number(league.season);
    if (!Number.isInteger(year) || year < 1) continue;
    const roster = (league.rosters || []).find((item) => item.owner_id === userId);
    if (!roster) continue;
    for (const entry of league.matchupInfo || []) {
      const week = entry.week;
      if (!Number.isInteger(week) || week < 1 || week > 18 || !completedWeek(league, year, week)) continue;
      const matches = (entry.matchups || []).filter((matchup) => matchup.roster_id === roster.roster_id);
      const matchup = matches[0];
      const activeSlots = (league.roster_positions || []).filter((slot) => !["BN", "IR", "TAXI"].includes(slot));
      if (matches.length !== 1) {
        addIssue(year, week, "The weekly matchup is missing or ambiguous.");
        continue;
      }
      if (!Array.isArray(matchup.starters) || !activeSlots.length || matchup.starters.length !== activeSlots.length) {
        addIssue(year, week, "The starter list is missing or does not match the configured lineup slots.");
        continue;
      }
      const starters = matchup.starters.filter((id) => id && id !== "0");
      if (new Set(starters).size !== starters.length) {
        addIssue(year, week, "The starter list contains duplicate players.");
        continue;
      }
      jobs.push({ year, week, starters });
    }
  }

  let evaluated = 0;
  await Promise.all(jobs.map(async ({ year, week, starters }) => {
    if (!starters.length) {
      evaluated++;
      cards[1].events.push({ year, week, tier: 3, detail: "0 starter-credited touchdowns" });
      return;
    }
    let stats: WeeklyStats;
    try {
      stats = await weeklyStats(year, week);
    } catch (error) {
      throw new Error(`${year} week ${week}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const counts = starters.map((id) => touchdownCount(id, stats[id]));
    if (counts.some((count) => count === undefined)) {
      const missingRows = starters.filter((id) => !stats[id]).map(playerName);
      const notPlayed = starters.filter((id) => stats[id] && stats[id].gp !== 1).map(playerName);
      const invalid = starters.filter((id, index) => stats[id]?.gp === 1 && counts[index] === undefined).map(playerName);
      const reasons = [
        missingRows.length ? `No weekly stats row for ${missingRows.join(", ")} (possibly a bye or inactive).` : "",
        notPlayed.length ? `Sleeper did not confirm a game played for ${notPlayed.join(", ")} (possibly a bye or inactive).` : "",
        invalid.length ? `Invalid touchdown statistics or player ID for ${invalid.join(", ")}.` : "",
      ].filter(Boolean);
      addIssue(year, week, reasons.join(" "));
      return;
    }
    evaluated++;
    const total = (counts as number[]).reduce((sum, count) => sum + count, 0);
    const high = total >= 12 ? 3 : total >= 10 ? 2 : total >= 8 ? 1 : total >= 6 ? 0 : -1;
    const low = total === 0 ? 3 : total <= 1 ? 2 : total <= 2 ? 1 : total <= 3 ? 0 : -1;
    if (high >= 0) cards[0].events.push({ year, week, tier: high, detail: `${total} starter-credited touchdowns` });
    if (low >= 0) cards[1].events.push({ year, week, tier: low, detail: `${total} starter-credited touchdowns` });
  }));

  if (issues.length) console.warn("Some touchdown achievement events could not be evaluated:", issues.sort().join(" "));
  for (const card of cards) {
    card.events.sort((a, b) => a.year - b.year || (a.week || 0) - (b.week || 0));
    if (!evaluated) card.unavailable = issues.length
      ? "Weekly starter touchdown data is missing or incomplete. Unconfirmed player stats are not treated as zero."
      : "No completed weeks with verifiable starter data were found.";
  }
  return cards;
}
