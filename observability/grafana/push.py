#!/usr/bin/env python3
"""Pushes the Glossodos dashboards, alert rules and email contact point to a Grafana stack.

Usage (Grafana Cloud: Administration -> Users and access -> Service accounts, role Editor, then a token):

    GRAFANA_URL=https://<stack>.grafana.net GRAFANA_TOKEN=glsa_... ALERT_EMAIL=you@example.com \\
        python3 observability/grafana/push.py

Re-running updates everything in place (fixed uids). The Prometheus data source is the stack's
default one, or the one named in GRAFANA_PROMETHEUS_UID. Rules route straight to the contact point
(no change to the notification policy tree), stay editable in the UI, and treat "no data" as OK:
a service sleeping on Render sends nothing, which is not an outage.
"""

import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
FOLDER_UID, FOLDER_TITLE = "glossodos", "Glossodos"
CONTACT_POINT = "Glossodos email"


def env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        sys.exit(f"{name} is not set (see the top of {pathlib.Path(__file__).name})")
    return value


URL = env("GRAFANA_URL").rstrip("/")
TOKEN = env("GRAFANA_TOKEN")


def call(method: str, path: str, body=None):
    request = urllib.request.Request(
        URL + path,
        method=method,
        data=None if body is None else json.dumps(body).encode(),
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            # Keep provisioned rules and contact points editable in the UI.
            "X-Disable-Provenance": "true",
        },
    )
    try:
        with urllib.request.urlopen(request) as response:
            text = response.read().decode()
            return json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} -> {e.code}: {e.read().decode()[:500]}")


def prometheus_uid() -> str:
    if uid := os.environ.get("GRAFANA_PROMETHEUS_UID", "").strip():
        return uid
    sources = [s for s in call("GET", "/api/datasources") if s["type"] == "prometheus"]
    if not sources:
        sys.exit("No Prometheus data source on this stack")
    chosen = next((s for s in sources if s.get("isDefault")), sources[0])
    print(f"data source: {chosen['name']} ({chosen['uid']})")
    return chosen["uid"]


def folder():
    # Asking for a folder that doesn't exist answers 403, not 404: look in the list instead.
    if not any(f["uid"] == FOLDER_UID for f in call("GET", "/api/folders?limit=1000")):
        call("POST", "/api/folders", {"uid": FOLDER_UID, "title": FOLDER_TITLE})
    print(f"folder: {FOLDER_TITLE}")


def dashboards():
    for path in sorted((HERE / "dashboards").glob("*.json")):
        board = json.loads(path.read_text())
        board.pop("id", None)
        call("POST", "/api/dashboards/db", {"dashboard": board, "folderUid": FOLDER_UID, "overwrite": True})
        print(f"dashboard: {board['title']}")


def contact_point():
    email = env("ALERT_EMAIL")
    point = {
        "uid": "glossodos-email",
        "name": CONTACT_POINT,
        "type": "email",
        "settings": {"addresses": email, "singleEmail": True},
        "disableResolveMessage": False,
    }
    existing = call("GET", "/api/v1/provisioning/contact-points") or []
    if any(p.get("uid") == point["uid"] for p in existing):
        call("PUT", f"/api/v1/provisioning/contact-points/{point['uid']}", point)
    else:
        call("POST", "/api/v1/provisioning/contact-points", point)
    print(f"contact point: {CONTACT_POINT}")


def alert_rules(datasource: str):
    for path in sorted((HERE / "alerts").glob("*.json")):
        group = json.loads(path.read_text().replace('"PROMETHEUS"', json.dumps(datasource)))
        for rule in group["rules"]:
            rule.update(folderUID=FOLDER_UID, ruleGroup=group["title"], orgID=1)
            rule["notification_settings"] = {"receiver": CONTACT_POINT}
        group["folderUid"] = FOLDER_UID
        call("PUT", f"/api/v1/provisioning/folder/{FOLDER_UID}/rule-groups/{group['title']}", group)
        print(f"alert rules: {', '.join(r['title'] for r in group['rules'])}")


if __name__ == "__main__":
    datasource = prometheus_uid()
    folder()
    dashboards()
    contact_point()
    alert_rules(datasource)
