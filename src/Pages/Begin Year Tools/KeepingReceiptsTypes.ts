export interface VotingPlayer {
  id: string;
  name: string;
}

export interface VotingTeam {
  id: string;
  name: string;
  voterName: string;
  positions: string[];
  starters: VotingPlayer[];
  bench: VotingPlayer[];
}

export type VoteChoice = 'best' | 'worst' | 'neither';

export interface VoterSummary {
  joined: boolean;
  best: string | null;
  worst: string | null;
  answers: Record<string, VoteChoice>;
}

export interface VotingSession {
  year: string;
  leagueId: string;
  teams: VotingTeam[];
  activeTeam: string | null;
  voting: boolean;
  voters: Record<string, VoterSummary>;
}

export interface HostState {
  session: VotingSession | null;
  room?: string;
  addresses: string[];
}

export interface PhoneState {
  year: string;
  teams: Pick<VotingTeam, 'id' | 'name' | 'voterName'>[];
  claimed: string[];
  activeTeam: string | null;
  voting: boolean;
  voterId: string | null;
  voter: { best: string | null; worst: string | null; answers: Record<string, VoteChoice> } | null;
}

export async function votingRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  let body;
  try {
    body = await response.json();
  } catch (reason) {
    if (reason instanceof SyntaxError) {
      throw new Error('The voting server returned an unexpected response. Run npm run vote:host and open the host URL it prints.');
    }
    throw reason;
  }
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
  return body as T;
}

export function postJson(body: object, headers: Record<string, string> = {}): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) };
}
