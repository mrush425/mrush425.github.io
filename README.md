# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.\
You will also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can’t go back!**

If you aren’t satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you’re on your own.

You don’t have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn’t feel obligated to use this feature. However we understand that this tool wouldn’t be useful if you couldn’t customize it when you are ready for it.

The production build also creates `build/404.html` so GitHub Pages serves the
React app for direct links to nested routes. The app loads league data before
rendering data-dependent routes and offers a retry if the request fails.

## Post Draft Rankings - Advanced

The original Post Draft Rankings page remains available as a backup. Advanced
voting runs on a local Node.js server; GitHub Pages cannot run the server.

1. On the host computer, install Node.js 18 or newer and download this repository.
2. In the repository folder, run `npm install`, then `npm run build`.
3. Run `npm run vote:host` and keep the terminal open. Open the host URL printed
   in the terminal (by default, `http://localhost:3001/begin-year-tools/post-draft-rankings-advanced`).
4. Enter the Sleeper league ID and load rosters. Phones on the same Wi-Fi scan
   the QR code and select their names. If several network addresses appear,
   select the host's Wi-Fi address. Guest networks or firewall settings may
   prevent phones from connecting.
5. Select a team and start voting. The host can move between teams, pause, or
   release a claimed name if someone changes phones. Votes are kept on release.
   Each person can choose one best and one worst team; to change either choice,
   return to the original team and change that vote first.
   To start over, export any votes you want to keep, then select **Start over**.
   This clears all votes and pauses voting while keeping teams and joined voters.
6. Export the CSV and import or append its rows in Google Sheets. Each voter has
   a `Year`, `Voter`, `Best team`, and `Worst team` row. Blank cells mean no
   best or worst choice was recorded.

The session and roster swaps are saved in `.post-draft-voting-session.json` on
the host computer, including the private join link and voter tokens; this file
is ignored by Git. Restarting the server restores it. Loading a new league
replaces that saved session after confirmation, so export it first. Share the
QR code only with participants: the link is unlisted, not authenticated, and
traffic on the local network is not encrypted. Press Ctrl+C to stop the server.
The host computer also needs internet access to load Sleeper league data.

## Troll achievements

Each troll's Achievements page shows earned, locked, and not-implemented badges.
Hover, focus, or select a badge for its requirements and qualifying seasons and
weeks. Implemented badges that cannot be calculated from the loaded data are
marked unavailable. Bench eligibility uses a season roster snapshot because weekly
reserve/taxi history is not available, so some bench results are approximate.
Opponent nicknames in achievement history link to their troll profiles.
Career collector totals cover completed regular-season games. Weekly Royalty
and Weekly Garbage Collector count comparable weeks across each season,
including playoffs; weeks with unpaired teams are excluded.

League Stats > Achievements combines badges from all historical roster owners.
A badge or tier is earned when any one troll earns it; career progress is not
added across trolls. Badge details link to the trolls who earned each event.
Unavailable individual data can leave league progress incomplete.
Negative position badges unlock for any starter at that position scoring below
zero, regardless of how negative the score is.

Touchdown badges count touchdowns credited to starters, including passing,
rushing, receiving, and defensive or special-teams touchdowns. A passing
touchdown counts for both the quarterback and receiver if both are starters.
Weekly touchdown data is loaded from Sleeper; incomplete player stats are
not counted as zero. Empty starting slots contribute zero.

Transaction history includes all Sleeper transaction types, including failed
claims, for every league week through the championship. The current season is
loaded live; archived seasons are stored in their existing `league.json`
snapshots. To refresh only archived transactions, run
`npm run snapshot:sleeper -- --all --transactions-only` (or use
`--season 2025 --transactions-only` for one season). A full snapshot also
includes transactions.

Waiver Wizard uses completed waiver pickups started in the same Sleeper
transaction week. Bargain Bin uses completed waiver claims and free-agent
adds in later completed weeks while the player remains acquired, excluding
weeks when that player changes rosters. It treats free-agent adds as $0 and
requires a known waiver bid.
The 2020 league was populated from a separate draft league; its bulk roster
import on September 6, 20:02–20:14 UTC is excluded from pickup achievements.

Badge definitions can provide an optional `image` URL in place of the emoji.
If the image cannot load, the badge falls back to its emoji.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).
