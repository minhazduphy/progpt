"""Provider registry. `get_providers([...])` returns instances by name."""
from __future__ import annotations

from .apify import ApifyProvider
from .base import JobProvider, RawListing
from .brightdata import BrightDataProvider
from .scrapingbee import ScrapingBeeProvider
from .serper import SerperProvider

# name -> provider class. Register new sources here (or via entry points later).
REGISTRY: dict[str, type[JobProvider]] = {
    ApifyProvider.name: ApifyProvider,
    SerperProvider.name: SerperProvider,
    BrightDataProvider.name: BrightDataProvider,
    ScrapingBeeProvider.name: ScrapingBeeProvider,
}


def get_providers(names: list[str]) -> list[JobProvider]:
    return [REGISTRY[n]() for n in names if n in REGISTRY]


__all__ = ["JobProvider", "RawListing", "REGISTRY", "get_providers"]
