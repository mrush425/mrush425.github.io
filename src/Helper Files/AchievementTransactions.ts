import { Achievement } from "../Interfaces/Achievement";
import LeagueData from "../Interfaces/LeagueData";
import { SleeperTransaction } from "../Interfaces/SleeperTransaction";
import playerData from "../Data/players.json";

type Acquisition = { type: string; week: number; bid?: number };
type PlayerMetadata = { full_name?: string; first_name?: string; last_name?: string };
const players: Record<string, PlayerMetadata> = playerData;

// The 2020 league was populated from its separate draft league in this window.
function is2020RosterImport(league: LeagueData, transaction: SleeperTransaction): boolean {
  return league.league_id === "608138707970629632" && transaction.type === "free_agent" &&
    transaction.status_updated >= Date.parse("2020-09-06T20:02:00Z") &&
    transaction.status_updated < Date.parse("2020-09-06T20:15:00Z");
}

function playerName(id: string): string {
  const player = players[id];
  return player?.full_name || [player?.first_name, player?.last_name].filter(Boolean).join(" ") || id;
}

function tierFor(score: number, thresholds: number[]): number {
  return thresholds.reduce((tier, threshold, index) => score >= threshold ? index : tier, -1);
}

export function getTransactionAchievements(data: LeagueData[], userId: string): Achievement[] {
  const wizard: Achievement = {
    id: "waiver-wizard", name: "Waiver Wizard", emoji: "🧙", category: "Transactions",
    description: "Start a player picked up on waivers in the same week.",
    tiers: [15, 20, 25, 30].map((points, index) => ({
      label: ["Bronze", "Silver", "Gold", "Platinum"][index],
      requirement: `Pickup scores at least ${points} points`,
    })),
    events: [],
  };
  const bargain: Achievement = {
    id: "bargain-bin", name: "Bargain Bin", emoji: "🏷️", category: "Transactions",
    description: "Start a waiver or free-agent pickup costing $5 or less.",
    tiers: [15, 20, 25, 30].map((points, index) => ({
      label: ["Bronze", "Silver", "Gold", "Platinum"][index],
      requirement: `Pickup scores at least ${points} points`,
    })),
    events: [],
  };
  const achievements = [wizard, bargain];
  bargain.description += " Only later weeks are counted; weeks when the player changes rosters are excluded.";
  const tradePartner: Achievement = {
    id: "trade-partner", name: "Trade Partner", emoji: "🤝", category: "Transactions",
    description: "Complete trades with other league members.",
    tiers: [5, 10, 15, 20].map((count, index) => ({
      label: ["Bronze", "Silver", "Gold", "Platinum"][index],
      requirement: `Complete ${count} ${count === 1 ? "trade" : "trades"}`,
    })),
    events: [],
  };
  achievements.push(tradePartner);
  const trades: Array<{ year: number; week: number; transaction: SleeperTransaction }> = [];
  const incomplete = new Set<string>();
  const bargainIncomplete = new Set<string>();
  let hasHistory = false;

  for (const league of data) {
    const roster = league.rosters?.find((item) => item.owner_id === userId);
    if (!roster) continue;
    const year = Number(league.season);
    const lastWeek = Number(league.settings?.playoff_week_start) + 2;
    if (!Number.isInteger(year) || !Number.isInteger(lastWeek) || lastWeek < 1) {
      incomplete.add(`${league.season}: invalid season or playoff schedule`);
      continue;
    }
    const weeks = new Map((league.transactionInfo || []).map((entry) => [entry.week, entry.transactions]));
    if (Array.from(weeks.values()).some(Array.isArray)) hasHistory = true;
    const sameSeason = String(league.nflSeasonInfo?.season) === String(league.season);
    const activeWeek = Number(league.nflSeasonInfo?.week);
    weeks.forEach((transactions, week) => {
      if (!Array.isArray(transactions) || week < 1 || week > lastWeek ||
        (sameSeason && Number.isFinite(activeWeek) && week >= activeWeek)) return;
      transactions.forEach((transaction) => {
        if (transaction.status === "complete" && transaction.type === "trade" &&
          Array.isArray(transaction.roster_ids) && transaction.roster_ids.length >= 2 &&
          transaction.roster_ids.includes(roster.roster_id)) {
          trades.push({ year, week, transaction });
        }
      });
    });
    const acquisitions = new Map<string, Acquisition>();
    let historyComplete = true;

    for (let week = 1; week <= lastWeek; week++) {
      if (sameSeason && Number.isFinite(activeWeek) && week >= activeWeek) break;
      const transactions = weeks.get(week);
      if (!Array.isArray(transactions)) {
        incomplete.add(`${year}: missing week ${week} transactions`);
        historyComplete = false;
        continue;
      }
      const completed = transactions.filter((transaction) => transaction.status === "complete")
        .sort((a, b) => a.status_updated - b.status_updated || a.created - b.created);
      const touched = new Set<string>();
      const weeklyWaivers = new Map<string, Acquisition>();
      completed.forEach((transaction) => {
        for (const [id, rosterId] of Object.entries(transaction.drops || {})) {
          if (rosterId === roster.roster_id) {
            touched.add(id);
            weeklyWaivers.delete(id);
          }
        }
        for (const [id, rosterId] of Object.entries(transaction.adds || {})) {
          if (rosterId === roster.roster_id) {
            touched.add(id);
            weeklyWaivers.delete(id);
            if (transaction.type === "waiver") weeklyWaivers.set(id, { type: "waiver", week });
          }
        }
      });

      const matchup = league.matchupInfo?.find((entry) => entry.week === week);
      const own = matchup?.matchups?.find((item) => item.roster_id === roster.roster_id);
      if (own && Array.isArray(own.starters)) {
        (own.starters || []).forEach((id, index) => {
          const waiver = weeklyWaivers.get(id);
          const acquisition = acquisitions.get(id);
          const priorPickup = historyComplete && acquisition && !touched.has(id) &&
            (acquisition.type === "waiver" || acquisition.type === "free_agent") ? acquisition : undefined;
          if (!waiver && !priorPickup) return;
          const playerScore = own.players_points?.[id];
          const starterScore = own.starters_points?.[index];
          const score = typeof playerScore === "number" && Number.isFinite(playerScore) ? playerScore : starterScore;
          if (typeof score !== "number" || !Number.isFinite(score)) {
            incomplete.add(`${year}: missing starter score in week ${week}`);
            return;
          }
          const wizardTier = tierFor(score, [15, 20, 25, 30]);
          if (waiver && wizardTier >= 0) {
            wizard.events.push({ tier: wizardTier, year, week, detail: `${playerName(id)} scored ${Number(score.toFixed(2))} points after a week ${week} waiver pickup.` });
          }
          const bargainTier = tierFor(score, [15, 20, 25, 30]);
          if (priorPickup && priorPickup.bid === undefined) bargainIncomplete.add(`${year}: missing waiver bid`);
          if (priorPickup && priorPickup.bid !== undefined && priorPickup.bid <= 5 && bargainTier >= 0) {
            const detail = `${playerName(id)} scored ${Number(score.toFixed(2))} points (acquired in week ${priorPickup.week} via ${priorPickup.type.replace("_", " ")}, $${priorPickup.bid}).`;
            bargain.events.push({ tier: bargainTier, year, week, detail });
          }
        });
      } else if (historyComplete && (!own || !Array.isArray(own.starters))) {
        incomplete.add(`${year}: missing lineup in week ${week}`);
      }

      completed.forEach((transaction: SleeperTransaction) => {
        Object.entries(transaction.drops || {}).forEach(([id, rosterId]) => {
          if (rosterId === roster.roster_id) acquisitions.delete(id);
        });
        Object.entries(transaction.adds || {}).forEach(([id, rosterId]) => {
          if (rosterId !== roster.roster_id) return;
          acquisitions.delete(id);
          if (is2020RosterImport(league, transaction)) return;
          if (!["waiver", "free_agent", "trade"].includes(transaction.type)) return;
          const bid = transaction.type === "free_agent" ? 0 : transaction.type === "waiver" ? transaction.settings?.waiver_bid : undefined;
          acquisitions.set(id, { type: transaction.type, week, bid: typeof bid === "number" && Number.isFinite(bid) ? bid : undefined });
        });
      });
    }
  }

  const tradeIds = new Set<string>();
  const thresholds = [5, 10, 15, 20];
  trades.sort((a, b) => a.year - b.year || a.week - b.week ||
    a.transaction.status_updated - b.transaction.status_updated || a.transaction.created - b.transaction.created);
  trades.forEach(({ year, week, transaction }) => {
    if (tradeIds.has(transaction.transaction_id)) return;
    tradeIds.add(transaction.transaction_id);
    const tier = thresholds.indexOf(tradeIds.size);
    if (tier >= 0) tradePartner.events.push({
      tier, year, week, detail: `${tradeIds.size} completed ${tradeIds.size === 1 ? "trade" : "trades"}.`,
    });
  });

  if (!hasHistory && data.some((league) => league.rosters?.some((roster) => roster.owner_id === userId))) {
    achievements.forEach((achievement) => { achievement.unavailable = "Weekly transaction history is not loaded."; });
  } else {
    const reasons = Array.from(new Set(Array.from(incomplete).concat(Array.from(bargainIncomplete))));
    if (reasons.length) console.warn(`Some transaction achievement events could not be evaluated: ${reasons.join("; ")}.`);
  }
  return achievements;
}
