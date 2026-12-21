# Neon Drift

Neon Drift is a browser survival arcade game with two-player online rooms.
Create a room, share its five-character code or invite link, then start a run
once the other pilot joins. Both pilots share the same hazards and cores. No account or GitHub login is required to play.

## Download and run

Install Python 3, then run `start-neon-drift.bat` on Windows or
`./start-neon-drift.sh` on macOS/Linux. The launcher installs the small
WebSocket dependency and starts the game server. Open `http://localhost:4173`
in your browser; no GitHub account or login is needed to play.
For a guided first launch, extract the ZIP and open `START-HERE.html`.

For another player on your local network, share the host computer's local IP
address on port `4173` and allow that port through its firewall. Players outside
your network need a publicly reachable server; a downloaded copy alone cannot
make the host computer reachable from the internet. GitHub Pages can host the
static files but cannot run the multiplayer room server.


