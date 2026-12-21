import asyncio
import json
import math
import mimetypes
import os
import secrets
from http import HTTPStatus
from pathlib import Path
from urllib.parse import unquote, urlsplit

import websockets

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", "4173"))
ROOMS = {}
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def new_code():
    while True:
        code = "".join(secrets.choice(ALPHABET) for _ in range(5))
        if code not in ROOMS:
            return code


def peer_list(room, client_id):
    return {
        peer_id: {key: value for key, value in peer.items() if key != "socket"}
        for peer_id, peer in room["players"].items()
        if peer_id != client_id
    }


async def send_json(socket, payload):
    await socket.send(json.dumps(payload, separators=(",", ":")))


async def broadcast_players(room, exclude_id=None):
    for client_id, player in tuple(room["players"].items()):
        if client_id == exclude_id:
            continue
        try:
            await send_json(
                player["socket"],
                {
                    "type": "players",
                    "players": peer_list(room, client_id),
                    "arena": room.get("arena"),
                },
            )
        except websockets.ConnectionClosed:
            continue


async def room_handler(socket, _path):
    room_code = None
    client_id = secrets.token_urlsafe(9)
    try:
        async for raw_message in socket:
            try:
                message = json.loads(raw_message)
            except (TypeError, json.JSONDecodeError):
                await send_json(socket, {"type": "error", "message": "Invalid message."})
                continue
            if not isinstance(message, dict):
                await send_json(socket, {"type": "error", "message": "Invalid message."})
                continue

            action = message.get("type")
            if room_code is None:
                if action == "create":
                    room_code = new_code()
                    ROOMS[room_code] = {
                        "host": client_id,
                        "started": False,
                        "players": {},
                        "arena": None,
                    }
                elif action == "join":
                    room_code = str(message.get("code", "")).upper()
                    room = ROOMS.get(room_code)
                    if not room:
                        await send_json(socket, {"type": "error", "message": "Room not found."})
                        continue
                    if len(room["players"]) >= 2:
                        await send_json(socket, {"type": "error", "message": "Room is full."})
                        continue
                else:
                    await send_json(socket, {"type": "error", "message": "Create or join a room first."})
                    continue

                room = ROOMS[room_code]
                player_name = "HOST" if client_id == room["host"] else "GUEST"
                room["players"][client_id] = {
                    "socket": socket,
                    "name": player_name,
                    "x": 0.5,
                    "y": 0.68,
                    "score": 0,
                    "alive": False,
                }
                await send_json(socket, {
                    "type": "room",
                    "code": room_code,
                    "playerId": client_id,
                    "players": peer_list(room, client_id),
                    "started": room["started"],
                    "arena": room.get("arena"),
                })
                await broadcast_players(room, client_id)
                continue

            room = ROOMS.get(room_code)
            if room is None or client_id not in room["players"]:
                await send_json(socket, {"type": "error", "message": "Room has closed."})
                continue

            if action == "state":
                player = room["players"][client_id]
                player["x"] = bounded_number(message.get("x"), 0.5, 0, 1)
                player["y"] = bounded_number(message.get("y"), 0.68, 0, 1)
                player["score"] = int(bounded_number(message.get("score"), 0, 0, 999999999))
                player["alive"] = bool(message.get("alive", False))
                if room["host"] == client_id:
                    room["arena"] = sanitize_arena(message.get("arena"))
                await broadcast_players(room, client_id)
            elif action == "collect":
                core_id = message.get("id")
                if isinstance(core_id, str) and len(core_id) <= 80:
                    arena = room.get("arena")
                    if arena:
                        arena["cores"] = [core for core in arena["cores"] if core["id"] != core_id]
                    for player in room["players"].values():
                        await send_json(player["socket"], {"type": "collect", "id": core_id})
            elif action == "start" and room["host"] == client_id:
                room["started"] = True
                room["arena"] = None
                for player in room["players"].values():
                    player["alive"] = False
                for player in room["players"].values():
                    await send_json(player["socket"], {"type": "start"})
            elif action == "leave":
                break
    except websockets.ConnectionClosed:
        pass
    finally:
        room = ROOMS.get(room_code)
        if room and client_id in room["players"]:
            del room["players"][client_id]
            if not room["players"]:
                del ROOMS[room_code]
            else:
                await broadcast_players(room)


async def serve_http(path, headers):
    if headers.get("Upgrade", "").lower() == "websocket":
        return None

    relative = unquote(urlsplit(path).path).lstrip("/") or "index.html"
    requested = (ROOT / relative).resolve()
    if not requested.is_relative_to(ROOT) or not requested.is_file():
        return HTTPStatus.NOT_FOUND, [("Content-Type", "text/plain")], b"Not found"

    content_type = mimetypes.guess_type(requested.name)[0] or "application/octet-stream"
    return HTTPStatus.OK, [
        ("Content-Type", content_type),
        ("Cache-Control", "no-store"),
    ], requested.read_bytes()


def bounded_number(value, default, minimum, maximum):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(number):
        return default
    return max(minimum, min(maximum, number))


def sanitize_arena(arena):
    if not isinstance(arena, dict):
        return None

    enemies = []
    raw_enemies = arena.get("enemies")
    if not isinstance(raw_enemies, list):
        raw_enemies = []
    for enemy in raw_enemies[:100]:
        if not isinstance(enemy, dict):
            continue
        enemies.append({
            "x": bounded_number(enemy.get("x"), 0.5, -0.2, 1.2),
            "y": bounded_number(enemy.get("y"), 0.5, -0.2, 1.2),
            "r": bounded_number(enemy.get("r"), 0.01, 0, 0.1),
            "vx": bounded_number(enemy.get("vx"), 0, -3, 3),
            "vy": bounded_number(enemy.get("vy"), 0, -3, 3),
            "angle": bounded_number(enemy.get("angle"), 0, -10000, 10000),
            "spin": bounded_number(enemy.get("spin"), 0, -10, 10),
            "life": bounded_number(enemy.get("life"), 0, 0, 3600),
        })

    cores = []
    raw_cores = arena.get("cores")
    if not isinstance(raw_cores, list):
        raw_cores = []
    for core in raw_cores[:10]:
        if not isinstance(core, dict) or not isinstance(core.get("id"), str):
            continue
        cores.append({
            "id": core["id"][:80],
            "x": bounded_number(core.get("x"), 0.5, 0, 1),
            "y": bounded_number(core.get("y"), 0.5, 0, 1),
            "r": bounded_number(core.get("r"), 0.01, 0, 0.1),
            "life": bounded_number(core.get("life"), 0, 0, 3600),
            "pulse": bounded_number(core.get("pulse"), 0, -10000, 10000),
        })

    return {
        "elapsed": bounded_number(arena.get("elapsed"), 0, 0, 86400),
        "enemies": enemies,
        "cores": cores,
    }


async def main():
    async with websockets.serve(
        room_handler,
        "0.0.0.0",
        PORT,
        process_request=serve_http,
        max_size=2048,
        ping_interval=20,
    ):
        print("Neon Drift multiplayer server listening on port 4173", flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
