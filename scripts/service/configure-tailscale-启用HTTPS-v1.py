"""Enable HTTPS for this computer's tailnet without persisting an API key."""

import getpass
import json
import os
from pathlib import Path
import subprocess
import urllib.error
import urllib.request


def main():
    executable = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Tailscale/tailscale.exe"
    status = json.loads(subprocess.check_output([str(executable), "status", "--json"], encoding="utf-8"))
    if status.get("BackendState") != "Running":
        raise RuntimeError("Sign in to Tailscale on this computer first.")

    api_key = getpass.getpass("Tailscale API key (hidden): ").strip()
    if not api_key.startswith("tskey-api-"):
        raise RuntimeError("Expected a Tailscale API key.")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def request(endpoint, method="GET", body=None):
        payload = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(
            "https://api.tailscale.com/api/v2/tailnet/-/" + endpoint,
            data=payload,
            method=method,
            headers={"Authorization": "Bearer " + api_key, "Content-Type": "application/json"},
        )
        with opener.open(req, timeout=20) as response:
            return json.load(response)

    devices = request("devices")["devices"]
    own_id = status["Self"]["ID"]
    own_device = next((d for d in devices if d.get("nodeId") == own_id), None)
    if own_device is None:
        raise RuntimeError("This API key does not belong to this computer's tailnet; no settings changed.")

    previous = request("settings")
    if previous.get("httpsEnabled") is not True:
        request("settings", "PATCH", {"httpsEnabled": True})
    current = request("settings")
    if current.get("httpsEnabled") is not True:
        raise RuntimeError("The API did not confirm HTTPS was enabled.")

    report = {
        "httpsEnabled": True,
        "changed": previous.get("httpsEnabled") is not True,
        "desktop": own_device.get("hostname"),
        "devices": [
            {key: device.get(key) for key in ("hostname", "os", "connectedToControl")}
            for device in devices
        ],
        "credentialPersisted": False,
    }
    directory = Path(__file__).resolve().parents[2] / ".codexbridge/network/tailscale"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "https-settings-v20.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report))


if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as error:
        raise SystemExit(f"Tailscale API returned HTTP {error.code}; credential was not saved.") from None
    except (RuntimeError, urllib.error.URLError) as error:
        raise SystemExit(str(error)) from None
