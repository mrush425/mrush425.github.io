import React, { useCallback, useEffect, useState } from 'react';
import { PhoneState, VoteChoice, postJson, votingRequest } from './KeepingReceiptsTypes';
import '../../Stylesheets/Begin Year Tools Stylesheets/KeepingReceipts.css';

const KeepingReceiptsVote: React.FC = () => {
  const room = window.location.pathname.split('/')[2] || '';
  const storageKey = `post-draft-voter-${room}`;
  const [token, setToken] = useState(() => localStorage.getItem(storageKey) || '');
  const [state, setState] = useState<PhoneState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const headers = { 'x-room-token': room, 'x-voter-token': token };
  const refresh = useCallback(async () => {
    try {
      const next = await votingRequest<PhoneState>('/api/voter/state', {
        headers: { 'x-room-token': room, 'x-voter-token': token },
      });
      setState(next);
      if (token && !next.voterId) {
        localStorage.removeItem(storageKey);
        setToken('');
        setError('Your name is no longer claimed. Select it again to reconnect.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reach the voting server.');
    }
  }, [room, token, storageKey]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 1500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const join = async (voterId: string) => {
    setBusy(true);
    try {
      const result = await votingRequest<{ token: string }>('/api/voter/join', postJson({ voterId }, headers));
      localStorage.setItem(storageKey, result.token);
      setToken(result.token);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to join.');
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const vote = async (choice: VoteChoice) => {
    if (!state?.activeTeam) return;
    setBusy(true);
    try {
      await votingRequest('/api/voter/vote', postJson({ teamId: state.activeTeam, choice }, headers));
      setError('');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to submit vote.');
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const currentTeam = state?.teams.find((team) => team.id === state.activeTeam);
  const voter = state?.teams.find((team) => team.id === state.voterId);
  const answer = state?.activeTeam && state.voter?.answers[state.activeTeam];
  return <main className="voting-page phone-voting">
    <h1>Keeping Receipts {state?.year}</h1>
    {error && <p role="alert" className="voting-error">{error}</p>}
    {!state ? <p>Connecting to the host...</p> : !state.voterId ?
      <><h2>Who are you?</h2><p>Select your name to join.</p>
        <div className="voting-name-list">{state.teams.map((team) =>
          <button type="button" key={team.id} disabled={busy || state.claimed.includes(team.id)}
            onClick={() => join(team.id)}>{team.voterName}{state.claimed.includes(team.id) ? ' (joined)' : ''}</button>)}</div>
      </> :
      <><p>Voting as <strong>{voter?.voterName}</strong></p>
        {state.voting && currentTeam ?
          <><h2>Voting on: {currentTeam.name}</h2>
            <p>Choose one best and one worst team for the entire session.</p>
            <div className="voting-choice-list">
              <button type="button" className="vote-best" disabled={busy} aria-pressed={answer === 'best'} onClick={() => vote('best')}>🏆 Best</button>
              <button type="button" className="vote-worst" disabled={busy} aria-pressed={answer === 'worst'} onClick={() => vote('worst')}>💩 Worst</button>
              <button type="button" disabled={busy} aria-pressed={answer === 'neither'} onClick={() => vote('neither')}>Neither</button>
            </div>
            {answer && <p role="status">Your vote: {answer}. You can change it while this team is selected.</p>}
          </> : <h2>Waiting for the host to start voting...</h2>}
      </>}
  </main>;
};

export default KeepingReceiptsVote;
