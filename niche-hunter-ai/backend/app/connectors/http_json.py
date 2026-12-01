"""Connecteur API JSON générique, pour un fournisseur dont tu as les droits (clé, licence, limites).

Désactivé tant qu'il n'est pas configuré et activé. Aucune API n'est préconfigurée : aucune API gratuite de ventes Vinted
n'est connue, et les accès non autorisés à Vinted sont refusés.
"""
from __future__ import annotations

import json
import os
import re
import urllib.request
from urllib.parse import urlparse

import pandas as pd

from .base import Connector

BLOCKED = re.compile(r"(^|\.)vinted\.[a-z.]+$", re.I)


def validate_url(url: str) -> str | None:
    try:
        u = urlparse(url)
    except ValueError:
        return "URL invalide"
    if u.scheme != "https" and u.hostname not in ("localhost", "127.0.0.1"):
        return "L'API doit être en HTTPS"
    if not u.hostname:
        return "URL invalide"
    if BLOCKED.search(u.hostname):
        return "Vinted n'est pas une source autorisée : pas d'API publique de ventes, et la collecte automatisée est interdite par ses conditions."
    return None


class HttpJsonConnector(Connector):
    name = "api_json"

    def __init__(self, url: str, items_path: str = "", auth_header: str = "", secret_env: str = "", timeout: int = 30):
        err = validate_url(url)
        if err:
            raise ValueError(err)
        self.url, self.items_path, self.auth_header, self.timeout = url, items_path, auth_header, timeout
        # la clé n'est jamais stockée en base : elle est lue dans une variable d'environnement
        self.secret = os.getenv(secret_env, "") if secret_env else ""

    def fetch(self) -> pd.DataFrame:
        headers = {"Accept": "application/json", "User-Agent": "niche-hunter-ai/1.0"}
        if self.auth_header and self.secret:
            headers[self.auth_header] = self.secret
        req = urllib.request.Request(self.url, headers=headers)
        with urllib.request.urlopen(req, timeout=self.timeout) as r:  # noqa: S310 (URL validée)
            body = json.loads(r.read().decode("utf-8"))
        for part in [p for p in self.items_path.split(".") if p]:
            body = body[int(part)] if isinstance(body, list) else body[part]
        if isinstance(body, dict):
            body = body.get("items") or body.get("data") or body.get("results")
        if not isinstance(body, list):
            raise ValueError("Réponse inattendue : tableau de résultats introuvable (renseigne le chemin des résultats)")
        return pd.json_normalize(body)


def secret_env_name(source_id: str) -> str:
    return f"NH_SECRET_{source_id.upper()}"
