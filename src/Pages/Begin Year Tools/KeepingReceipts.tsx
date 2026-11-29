import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getLeagueData } from '../../SleeperApiMethods';
import { getPlayerName } from '../../Helper Files/HelperMethods';
import trollData from '../../Data/trollData.json';
import playerData from '../../Data/players.json';
import { HostState, VotingPlayer, VotingSession, VotingTeam, postJson, votingRequest } from './KeepingReceiptsTypes';
import '../../Stylesheets/Begin Year Tools Stylesheets/PostDraftRankings.css';
import '../../Stylesheets/Begin Year Tools Stylesheets/KeepingReceipts.css';

export function createVotesCsv(session: VotingSession): string {
  const cell = (value: string) => {
    const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const name = (id: string | null) => session.teams.find((team) => team.id === id)?.name || '';
  const rows = [
    ['Year', 'Voter', 'Best team', 'Worst team'],
    ...session.teams.map((team) => [
      session.year, team.voterName, name(session.voters[team.id].best), name(session.voters[team.id].worst),
    ]),
  ];
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

const KeepingReceipts: React.FC = () => {
  const [host, setHost] = useState<HostState | null>(null);
  const [leagueId, setLeagueId] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedStarter, setSelectedStarter] = useState<{ team: string; index: number } | null>(null);
  const [showQr, setShowQr] = useState(true);

  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const refresh = useCallback(async () => {
    try {
      const state = await votingRequest<HostState>('/api/host/state');
      setHost(state);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reach the voting server.');
    }
  }, []);

  useEffect(() => {
    if (!local) return;
    refresh();
    const timer = window.setInterval(refresh, 2000);
    return () => window.clearInterval(timer);
  }, [local, refresh]);

  useEffect(() => {
    if (host?.addresses.length && !host.addresses.includes(address)) setAddress(host.addresses[0]);
  }, [host, address]);

  const action = async (endpoint: string, body: object) => {
    try {
      const state = await votingRequest<HostState>(`/api/host/${endpoint}`, postJson(body));
      setHost(state);
      setError('');
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update the session.');
      return false;
    }
  };

  const loadLeague = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!leagueId.trim()) return;
    if (host?.session && !window.confirm('Replace the saved session? Export its votes first if you need them.')) return;
    setLoading(true);
    try {
      const leagues = await getLeagueData(leagueId.trim());
      const league = leagues.find((item) => item.league_id === leagueId.trim());
      if (!league?.rosters?.length) throw new Error('No rosters were returned for this league.');
      const player = (id: string): VotingPlayer => {
        const info = (playerData as Record<string, { team?: string | null }>)[id];
        return { id, name: `${getPlayerName(id)}${id === 'CLE' || info?.team === 'CLE' ? ' 💩' : ''}` };
      };
      const teams: VotingTeam[] = league.rosters.map((roster) => {
        const troll = trollData.find((item) => item['Sleeper ID'] === roster.owner_id);
        const user = league.users.find((item) => item.user_id === roster.owner_id);
        const voterName = troll?.['Troll Name'] || user?.display_name || roster.owner_id;
        return {
          id: roster.owner_id, voterName, name: troll?.Nickname || voterName,
          positions: league.roster_positions, starters: roster.starters.map(player),
          bench: roster.players.filter((id) => !roster.starters.includes(id)).map(player),
        };
      }).sort((a, b) => a.voterName.localeCompare(b.voterName));
      await action('session', { leagueId: league.league_id, year: league.season, teams, replace: Boolean(host?.session) });
      setSelectedStarter(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load league rosters.');
    } finally {
      setLoading(false);
    }
  };

  const session = host?.session;
  useEffect(() => {
    if (session?.voting) setShowQr(false);
  }, [session?.voting]);

  const exportVotes = () => {
    if (!session) return;
    const blob = new Blob([createVotesCsv(session)], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `keeping-receipts-${session.year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!local) {
    return <div className="voting-page"><h1>Keeping Receipts</h1>
      <p>This page runs on the host computer, not on GitHub Pages.</p>
      <p>Start the local voting server, then open the host URL it prints. See the repository instructions for setup.</p>
    </div>;
  }

  const voteUrl = host?.room && address ? `http://${address}:${window.location.port}/vote/${host.room}` : '';
  const activeTeam = session?.teams.find((team) => team.id === session.activeTeam);
  const answered = session?.activeTeam
    ? Object.values(session.voters).filter((voter) => voter.answers[session.activeTeam!]).length : 0;
  const moveTeam = (delta: number) => {
    if (!session) return;
    const current = session.teams.findIndex((team) => team.id === session.activeTeam);
    const next = current + delta;
    if (next >= 0 && next < session.teams.length) action('select', { teamId: session.teams[next].id });
  };
  const leagueForm = <form className="post-draft-league-form" onSubmit={loadLeague}>
    <label htmlFor="advanced-league-id">League ID</label>
    <input id="advanced-league-id" value={leagueId} onChange={(event) => setLeagueId(event.target.value)} />
    <button disabled={loading || !leagueId.trim()}>{loading ? 'Loading...' : 'Load rosters'}</button>
  </form>;

  return <div className="begin-year-tools-page post-draft-rankings-page advanced-rankings">
    <h1>Keeping Receipts</h1>
    {!session && leagueForm}
    {error && <p role="alert" className="voting-error">{error}</p>}
    {session && <>
      <div className="voting-host-controls">
        <div>
          <strong>{session.year} voting session</strong>
          <p>Current team: {activeTeam?.name || 'None'} · {answered}/{session.teams.length} responded</p>
          <div className="voting-buttons">
            <button type="button" onClick={() => action('voting', { voting: !session.voting })}>
              {session.voting ? 'Pause voting' : 'Start voting'}
            </button>
            <button type="button" disabled={session.teams[0].id === session.activeTeam} onClick={() => moveTeam(-1)}>Previous team</button>
            <button type="button" disabled={session.teams[session.teams.length - 1].id === session.activeTeam} onClick={() => moveTeam(1)}>Next team</button>
            <button type="button" onClick={exportVotes}>Export votes (CSV)</button>
            <button type="button" onClick={async () => {
              if (window.confirm('Start over? This clears all votes and pauses voting. Teams and joined voters will be kept. Export votes first if needed.')) {
                if (await action('reset', {})) setSelectedStarter(null);
              }
            }}>Start over</button>
          </div>
          <details>
            <summary>Joined voters / release a name</summary>
            {session.teams.map((team) => <div key={team.id} className="voting-claim">
              {team.voterName}: {session.voters[team.id].joined ? 'Joined' : 'Not joined'}
              {session.voters[team.id].joined && <button type="button" onClick={() => {
                if (window.confirm(`Release ${team.voterName}'s name? Their votes will be kept.`)) action('release', { voterId: team.id });
              }}>Release</button>}
            </div>)}
          </details>
          <details className="voting-change-league">
            <summary>Change league</summary>
            {leagueForm}
          </details>
        </div>
        <div className="voting-join">
          <div className="voting-buttons">
            <button type="button" aria-expanded={showQr} aria-controls="voting-qr"
              onClick={() => setShowQr(!showQr)}>{showQr ? 'Hide QR code' : 'Show QR code'}</button>
          </div>
          {showQr && <div className="voting-qr" id="voting-qr">
            {host.addresses.length > 1 && <label>Wi-Fi address
              <select value={address} onChange={(event) => setAddress(event.target.value)}>
                {host.addresses.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>}
            {voteUrl ? <><QRCodeSVG value={voteUrl} size={160} bgColor="#ffffff" title="Scan to join voting" />
              <span>Scan to join on the same Wi-Fi</span><a href={voteUrl}>{voteUrl}</a></>
              : <p>No local network address found. Connect the host to Wi-Fi.</p>}
          </div>}
        </div>
      </div>
      <p>Select a team to change the current vote. Each voter may choose one best and one worst team.</p>
      <div className="post-draft-rankings-grid">
        {session.teams.map((team) => <section key={team.id}
          className={`post-draft-team ${session.activeTeam === team.id ? 'voting-current-team' : ''}`}>
          <button type="button" className="voting-team-select" onClick={() => action('select', { teamId: team.id })}
            aria-pressed={session.activeTeam === team.id}>{team.name}</button>
          <table><tbody><tr><td><ul>
            {team.starters.map((player, index) => <li key={`${player.id}-${index}`}>
              <button type="button" className={selectedStarter?.team === team.id && selectedStarter.index === index ? 'post-draft-selected-player' : ''}
                aria-label={`Select ${player.name} to swap`} onClick={() => setSelectedStarter({ team: team.id, index })}>
                {team.positions[index] === 'FLEX' ? 'FL' : team.positions[index] === 'DEF' ? 'D' : team.positions[index]}
              </button><span>{player.name}</span>
            </li>)}
            <li className="voting-bench-gap" aria-hidden="true" />
            {team.bench.map((player, index) => <li key={`${player.id}-${index}`}>
              <button type="button" aria-label={`Swap ${player.name} with selected starter`} onClick={async () => {
                if (selectedStarter?.team === team.id) {
                  if (await action('roster', { teamId: team.id, starterIndex: selectedStarter.index, benchIndex: index })) setSelectedStarter(null);
                }
              }}>B</button><span>{player.name}</span>
            </li>)}
          </ul></td></tr></tbody></table>
          <div className="voting-team-votes">
            {session.teams.filter((voter) => session.voters[voter.id].best === team.id).map((voter) =>
              <div key={voter.id} className="voting-best">🏆 {voter.voterName}</div>)}
            {session.teams.filter((voter) => session.voters[voter.id].worst === team.id).map((voter) =>
              <div key={voter.id} className="voting-worst">💩 {voter.voterName}</div>)}
          </div>
        </section>)}
      </div>
    </>}
  </div>;
};

export default KeepingReceipts;
