const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createVotingServer } = require('./keeping-receipts-server');

test('local session enforces identities and votes, and survives a restart', async (t) => {
  const file = path.join(os.tmpdir(), `post-draft-test-${crypto.randomBytes(8).toString('hex')}.json`);
  let server = createVotingServer({ sessionFile: file });
  const listen = () => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const close = () => new Promise((resolve) => server.close(resolve));
  await listen();
  t.after(async () => {
    await close();
    if (fs.existsSync(file)) fs.unlinkSync(file);
    if (fs.existsSync(`${file}.tmp`)) fs.unlinkSync(`${file}.tmp`);
  });
  const request = async (endpoint, body, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${endpoint}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  const teams = ['a', 'b', 'c'].map((id) => ({
    id, name: `Team ${id}`, voterName: `Voter ${id}`, positions: ['QB'],
    starters: [{ id: `${id}1`, name: 'Starter' }], bench: [{ id: `${id}2`, name: 'Bench' }],
  }));
  assert.equal((await request('/api/host/reset', {})).status, 404);
  const created = await request('/api/host/session', { year: '2026', leagueId: '123', teams });
  assert.equal(created.status, 200);
  const room = created.data.room;
  const roomHeaders = { 'x-room-token': room };
  assert.equal((await request('/api/voter/state')).status, 404);
  assert.equal((await request('/api/host/state', undefined, { Host: 'example.com' })).status, 403);
  assert.equal((await request('/api/host/session', { year: '2026', leagueId: '123', teams })).status, 409);

  const joined = await request('/api/voter/join', { voterId: 'a' }, roomHeaders);
  assert.equal(joined.status, 200);
  const voterHeaders = { ...roomHeaders, 'x-voter-token': joined.data.token };
  assert.equal((await request('/api/voter/join', { voterId: 'a' }, roomHeaders)).status, 409);
  assert.equal((await request('/api/voter/vote', { teamId: 'a', choice: 'best' }, voterHeaders)).status, 409);
  await request('/api/host/voting', { voting: true });
  assert.equal((await request('/api/voter/vote', { teamId: 'a', choice: 'best' }, voterHeaders)).status, 200);
  await request('/api/host/select', { teamId: 'b' });
  assert.equal((await request('/api/voter/vote', { teamId: 'a', choice: 'worst' }, voterHeaders)).status, 409);
  assert.equal((await request('/api/voter/vote', { teamId: 'b', choice: 'best' }, voterHeaders)).status, 409);
  assert.equal((await request('/api/voter/vote', { teamId: 'b', choice: 'worst' }, voterHeaders)).status, 200);
  await request('/api/host/select', { teamId: 'c' });
  assert.equal((await request('/api/voter/vote', { teamId: 'c', choice: 'neither' }, voterHeaders)).status, 200);
  await request('/api/host/roster', { teamId: 'a', starterIndex: 0, benchIndex: 0 });

  await close();
  server = createVotingServer({ sessionFile: file });
  await listen();
  const restored = await request('/api/host/state');
  assert.equal(restored.data.session.year, '2026');
  assert.equal(restored.data.session.voters.a.best, 'a');
  assert.equal(restored.data.session.voters.a.worst, 'b');
  assert.equal(restored.data.session.voters.a.answers.c, 'neither');
  assert.equal(restored.data.session.teams[0].starters[0].id, 'a2');
  assert.equal((await request('/api/voter/state', undefined, voterHeaders)).data.voterId, 'a');
  await request('/api/host/select', { teamId: 'a' });
  assert.equal((await request('/api/voter/vote', { teamId: 'a', choice: 'neither' }, voterHeaders)).status, 200);
  await request('/api/host/select', { teamId: 'c' });
  assert.equal((await request('/api/voter/vote', { teamId: 'c', choice: 'best' }, voterHeaders)).status, 200);
  await request('/api/host/release', { voterId: 'a' });
  assert.equal((await request('/api/voter/vote', { teamId: 'c', choice: 'worst' }, voterHeaders)).status, 403);
  const rejoined = await request('/api/voter/join', { voterId: 'a' }, roomHeaders);
  assert.equal(rejoined.status, 200);
  const final = await request('/api/host/state');
  assert.equal(final.data.session.voters.a.best, 'c');
  assert.equal(final.data.session.voters.a.worst, 'b');

  const reset = await request('/api/host/reset', {});
  assert.equal(reset.status, 200);
  assert.equal(reset.data.room, room);
  assert.equal(reset.data.session.voting, false);
  assert.equal(reset.data.session.activeTeam, 'a');
  assert.deepEqual(reset.data.session.voters.a, { joined: true, best: null, worst: null, answers: {} });
  assert.equal(reset.data.session.teams[0].starters[0].id, 'a2');
  const rejoinedHeaders = { ...roomHeaders, 'x-voter-token': rejoined.data.token };
  assert.equal((await request('/api/voter/state', undefined, rejoinedHeaders)).data.voterId, 'a');
  assert.equal((await request('/api/voter/vote', { teamId: 'a', choice: 'best' }, rejoinedHeaders)).status, 409);

  await close();
  server = createVotingServer({ sessionFile: file });
  await listen();
  const resetRestored = await request('/api/host/state');
  assert.equal(resetRestored.data.session.voting, false);
  assert.deepEqual(resetRestored.data.session.voters.a, { joined: true, best: null, worst: null, answers: {} });
  assert.equal((await request('/api/voter/state', undefined, rejoinedHeaders)).data.voterId, 'a');
});
