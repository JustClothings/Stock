from __future__ import annotations

from abc import ABC, abstractmethod

import pandas as pd


class Connector(ABC):
    """Interface commune : renvoie un tableau de lignes brutes, ensuite normalisé par l'importateur."""

    name: str = "connector"

    @abstractmethod
    def fetch(self) -> pd.DataFrame: ...
