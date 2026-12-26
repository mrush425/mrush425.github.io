const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const build = path.join(root, 'build');
const defaultSessionFile = path.join(root, '.keeping-receipts-session.json');
const previousSessionFile = path.join(root, '.post-draft-voting-session.json');

function createVotingServer({ sessionFile = defaultSessionFile } = {}) {
  let session = null;
  const existingSessionFile = fs.existsSync(sessionFile)
    ? sessionFile
    : sessionFile === defaultSessionFile && fs.existsSync(previousSessionFile) ? previousSessionFile : null;
  if (existingSessionFile) {
    session = JSON.parse(fs.readFileSync(existingSessionFile, 'utf8'));
  }

  const save = () => {
    const temporaryFile = `${sessionFile}.tmp`;
    fs.writeFileSync(temporaryFile, JSON.stringify(session), { mode: 0o600 });
    fs.renameSync(temporaryFile, sessionFile);
  };
  const send = (res, status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  };
  const fail = (res, status, message) => send(res, status, { error: message });
  const publicState = () => session && ({
    year: session.year,
    leagueId: session.leagueId,
    teams: session.teams,
    activeTeam: session.activeTeam,
    voting: session.voting,
    voters: Object.fromEntries(Object.entries(session.voters).map(([id, voter]) => [
      id, { joined: Boolean(voter.token), best: voter.best, worst: voter.worst, answers: voter.answers }
    ])),
  });
  const localAddress = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const hostRequest = (req) => {
    if (!localAddress(req)) return false;
    const hostname = (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) return false;
    return !req.headers.origin || req.headers.origin === `http://${req.headers.host}`;
  };
  const readBody = async (req) => {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 1024 * 1024) throw new Error('Request is too large.');
    }
    return JSON.parse(body);
  };
  const addresses = () => Object.values(os.networkInterfaces()).flat()
    .filter((entry) => entry && entry.family === 'IPv4' && !entry.internal)
    .map((entry) => entry.address);
  const token = () => crypto.randomBytes(24).toString('hex');
  const teamExists = (id) => session.teams.some((team) => team.id === id);

  const server = http.createServer(async (req, res) => {
    let previousSession;
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        if (url.pathname.startsWith('/api/host/')) {
          if (!hostRequest(req)) return fail(res, 403, 'Host controls are only available on the host computer.');
          if (req.method === 'GET' && url.pathname === '/api/host/state') {
            return send(res, 200, { session: publicState(), room: session?.room, addresses: addresses() });
          }
          if (req.method !== 'POST') return fail(res, 405, 'Method not allowed.');
          const body = await readBody(req);
          previousSession = session && JSON.parse(JSON.stringify(session));
          if (url.pathname === '/api/host/session') {
            if (session && !body.replace) return fail(res, 409, 'A saved session already exists.');
            if (!/^\d{4}$/.test(String(body.year)) || typeof body.leagueId !== 'string' ||
                !Array.isArray(body.teams) || !body.teams.length ||
                body.teams.some((team) => !team.id || !team.name || !Array.isArray(team.starters) || !Array.isArray(team.bench)) ||
                new Set(body.teams.map((team) => team.id)).size !== body.teams.length) {
              return fail(res, 400, 'Invalid league, year, or roster data.');
            }
            session = {
              room: token(), year: String(body.year), leagueId: body.leagueId,
              teams: body.teams, activeTeam: body.teams[0].id, voting: false,
              voters: Object.fromEntries(body.teams.map((team) => [
                team.id, { token: null, best: null, worst: null, answers: {} }
              ])),
            };
          } else {
            if (!session) return fail(res, 404, 'No voting session is loaded.');
            if (url.pathname === '/api/host/select') {
              if (!teamExists(body.teamId)) return fail(res, 400, 'Invalid team.');
              session.activeTeam = body.teamId;
            } else if (url.pathname === '/api/host/voting') {
              if (typeof body.voting !== 'boolean') return fail(res, 400, 'Invalid voting state.');
              if (body.voting && !session.activeTeam) return fail(res, 400, 'Select a team first.');
              session.voting = body.voting;
            } else if (url.pathname === '/api/host/release') {
              if (!session.voters[body.voterId]) return fail(res, 400, 'Invalid voter.');
              session.voters[body.voterId].token = null;
            } else if (url.pathname === '/api/host/reset') {
              session.activeTeam = session.teams[0].id;
              session.voting = false;
              for (const voter of Object.values(session.voters)) {
                voter.best = null;
                voter.worst = null;
                voter.answers = {};
              }
            } else if (url.pathname === '/api/host/roster') {
              const team = session.teams.find((item) => item.id === body.teamId);
              if (!team || !Number.isInteger(body.starterIndex) || !Number.isInteger(body.benchIndex) ||
                  !team.starters[body.starterIndex] || !team.bench[body.benchIndex]) {
                return fail(res, 400, 'Invalid roster selection.');
              }
              [team.starters[body.starterIndex], team.bench[body.benchIndex]] =
                [team.bench[body.benchIndex], team.starters[body.starterIndex]];
            } else {
              return fail(res, 404, 'Unknown host action.');
            }
          }
          save();
          return send(res, 200, { session: publicState(), room: session.room, addresses: addresses() });
        }

        if (!session || req.headers['x-room-token'] !== session.room) return fail(res, 404, 'Voting session not found.');
        const voterId = Object.keys(session.voters).find((id) =>
          session.voters[id].token && session.voters[id].token === req.headers['x-voter-token']);
        if (req.method === 'GET' && url.pathname === '/api/voter/state') {
          return send(res, 200, {
            year: session.year, teams: session.teams.map(({ id, name, voterName }) => ({ id, name, voterName })),
            claimed: Object.keys(session.voters).filter((id) => session.voters[id].token),
            activeTeam: session.activeTeam, voting: session.voting, voterId: voterId || null,
            voter: voterId ? session.voters[voterId] : null,
          });
        }
        if (req.method !== 'POST') return fail(res, 405, 'Method not allowed.');
        const body = await readBody(req);
        if (url.pathname === '/api/voter/join') {
          if (!session.voters[body.voterId]) return fail(res, 400, 'Invalid voter.');
          if (session.voters[body.voterId].token) return fail(res, 409, 'That name is already claimed. Ask the host to release it if needed.');
          if (voterId) return fail(res, 409, 'This phone has already joined.');
          previousSession = JSON.parse(JSON.stringify(session));
          session.voters[body.voterId].token = token();
          save();
          return send(res, 200, { token: session.voters[body.voterId].token });
        }
        if (url.pathname === '/api/voter/vote') {
          if (!voterId) return fail(res, 403, 'Join the session first.');
          if (!session.voting || !session.activeTeam) return fail(res, 409, 'Voting is not currently open.');
          if (body.teamId !== session.activeTeam) return fail(res, 409, 'The current team changed. Please vote again.');
          if (!['best', 'worst', 'neither'].includes(body.choice)) return fail(res, 400, 'Invalid vote.');
          const voter = session.voters[voterId];
          if (body.choice !== 'neither' && voter[body.choice] && voter[body.choice] !== body.teamId) {
            const previous = session.teams.find((team) => team.id === voter[body.choice]);
            return fail(res, 409, `You already voted ${body.choice} for ${previous.name}. Ask the host to return to that team to change it.`);
          }
          previousSession = JSON.parse(JSON.stringify(session));
          if (voter.best === body.teamId) voter.best = null;
          if (voter.worst === body.teamId) voter.worst = null;
          if (body.choice !== 'neither') voter[body.choice] = body.teamId;
          voter.answers[body.teamId] = body.choice;
          save();
          return send(res, 200, { ok: true });
        }
        return fail(res, 404, 'Unknown voting action.');
      }

      if (req.method !== 'GET') return fail(res, 405, 'Method not allowed.');
      let file;
      if (url.pathname === '/' || url.pathname === '/begin-year-tools/keeping-receipts' ||
          url.pathname === '/begin-year-tools/post-draft-rankings-advanced') {
        if (!hostRequest(req)) return fail(res, 403, 'The host page is only available on the host computer.');
        file = path.join(build, 'index.html');
      } else if (/^\/vote\/[a-f0-9]{48}$/.test(url.pathname)) {
        if (!session || url.pathname.slice(6) !== session.room) return fail(res, 404, 'Voting session not found.');
        file = path.join(build, 'index.html');
      } else if (url.pathname.startsWith('/static/')) {
        file = path.resolve(build, `.${url.pathname}`);
        if (!file.startsWith(`${path.join(build, 'static')}${path.sep}`)) return fail(res, 403, 'Invalid path.');
      } else if (['/favicon.ico', '/manifest.json', '/logo192.png', '/logo512.png'].includes(url.pathname)) {
        file = path.join(build, url.pathname.slice(1));
      } else {
        return fail(res, 404, 'Page not found.');
      }
      if (!fs.existsSync(file)) return fail(res, 404, 'Build files not found. Run npm run build first.');
      const contentTypes = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };
      res.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    } catch (error) {
      if (previousSession !== undefined) session = previousSession;
      console.error('Voting server error:', error);
      if (!res.headersSent) fail(res, 500, 'The voting server could not complete the request. Check the host console.');
      else res.destroy();
    }
  });
  return server;
}

if (require.main === module) {
  if (!fs.existsSync(path.join(build, 'index.html'))) {
    console.error('No production build found. Run npm run build before starting the voting server.');
    process.exit(1);
  }
  const port = Number(process.env.PORT || 3001);
  const server = createVotingServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`Host page: http://localhost:${port}/begin-year-tools/keeping-receipts`);
    console.log('Keep this window open while voting. Phones must use the QR code on the same Wi-Fi.');
  });
}

module.exports = { createVotingServer };
