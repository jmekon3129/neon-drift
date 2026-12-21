# Neon Drift

Neon Drift is a browser survival arcade game with two-player online rooms.
Create a room, share its five-character code or invite link, then start a run
once the other pilot joins. Both pilots share the same hazards and cores. No
account or GitHub login is required to play.

## Run locally

```sh
python3 -m pip install -r requirements.txt
python3 server.py
```

Open `http://localhost:4173`. To let another player join, host the server on a
public HTTPS service that supports WebSockets and share its URL. GitHub Pages
can host the static files but cannot run the multiplayer room server.

## Deploy on Render

The included `render.yaml` configures a Render Starter web service, which stays
running and supports WebSockets. In Render, create a new Blueprint from this
repository and apply the `neon-drift` service. Once it is live, share its
`onrender.com` URL; players can create a room and invite each other with its
code or invite link. A Render account and a paid Starter service are required.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/jmekon3129/neon-drift)

## Deploy on Oracle Cloud Always Free

The `oracle-cloud-init.yaml` file installs the game server and Caddy on an
Ubuntu VM. In Oracle Cloud, create an Always Free Ampere A1 Flex instance with
Ubuntu, a public IP, and this file pasted into the instance's cloud-init
user-data field. Allow inbound TCP port 80 in the instance's subnet security
list or network security group. After the instance finishes initializing,
open `http://<public-ip>/`. The game and room server will start automatically
after a reboot. This setup uses HTTP; add a domain and configure Caddy for
HTTPS before using it for sensitive traffic.
