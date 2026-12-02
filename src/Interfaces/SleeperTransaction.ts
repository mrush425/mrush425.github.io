export interface SleeperTransaction {
  transaction_id: string;
  type: string;
  status: string;
  created: number;
  status_updated: number;
  leg: number;
  adds: Record<string, number> | null;
  drops: Record<string, number> | null;
  settings: { waiver_bid?: number; [key: string]: unknown } | null;
  [key: string]: unknown;
}

export interface TransactionInfo {
  week: number;
  transactions: SleeperTransaction[];
}
