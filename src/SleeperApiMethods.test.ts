import { getTransactionData } from "./SleeperApiMethods";
import LeagueData from "./Interfaces/LeagueData";

afterEach(() => jest.restoreAllMocks());

test("loads every weekly transaction response through the championship", async () => {
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
    ok: true, json: async () => [{ transaction_id: "123", type: "trade", status: "complete" }],
  } as Response);
  const league = { league_id: "league", season: "2025", settings: { playoff_week_start: 15 } } as LeagueData;
  const result = await getTransactionData(league);
  expect(result).toHaveLength(17);
  expect(fetchMock).toHaveBeenLastCalledWith("https://api.sleeper.app/v1/league/league/transactions/17");
  expect(result[16]).toEqual({ week: 17, transactions: [{ transaction_id: "123", type: "trade", status: "complete" }] });
});

test("reports failed or invalid transaction responses", async () => {
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 503 } as Response);
  const league = { league_id: "league", season: "2025", settings: { playoff_week_start: 1 } } as LeagueData;
  await expect(getTransactionData(league)).rejects.toThrow("2025 week 1 transactions (HTTP 503)");
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ error: "bad response" }) } as Response);
  await expect(getTransactionData(league)).rejects.toThrow("Invalid 2025 week 1 transaction response");
});
