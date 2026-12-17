"""Offline, exact-version advisory matching for the active Python interpreter."""

from __future__ import annotations

import argparse
import json
import re
import stat
import sys
from importlib import metadata
from pathlib import Path
from typing import Any

_MAX_BYTES = 32 * 1024 * 1024
_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,199}", re.ASCII)
_VERSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.+!\-]{0,199}", re.ASCII)
_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,119}", re.ASCII)


def _package_name(value: object) -> str:
    if not isinstance(value, str) or not _NAME.fullmatch(value):
        raise ValueError("Invalid distribution name")
    return re.sub(r"[-_.]+", "-", value).lower()


def _version(value: object) -> str:
    if not isinstance(value, str) or not _VERSION.fullmatch(value):
        raise ValueError("Invalid distribution version")
    return value


def _entries(record: dict[str, Any], field: str) -> list[Any]:
    value = record.get(field, [])
    if not isinstance(value, list):
        raise ValueError(f"Invalid OSV {field} list")
    return value


def _load_advisories(path: Path) -> list[Any]:
    """Bound local reads; refuse non-regular files and never fetch a database."""
    if not stat.S_ISREG(path.stat().st_mode):
        raise ValueError("Expected a regular advisory file")
    with path.open("rb") as stream:
        raw = stream.read(_MAX_BYTES + 1)
    if len(raw) > _MAX_BYTES:
        raise ValueError("Advisory file exceeds size limit")
    parsed = json.loads(raw)
    return parsed if isinstance(parsed, list) else [parsed]


def installed_inventory() -> tuple[list[tuple[str, str]], int]:
    """Read only distribution metadata without importing any target dependency."""
    inventory = []
    skipped = 0
    for dist in metadata.distributions():
        try:
            inventory.append(
                (_package_name(dist.metadata.get("Name")), _version(dist.version))
            )
        except (ValueError, OSError):
            skipped += 1
    return inventory, skipped


def build_report(
    inventory: list[tuple[str, str]], advisories: list[Any]
) -> dict[str, Any]:
    """Identify literal matches, never infer safety from non-matches."""
    installed: dict[str, set[str]] = {}
    for name, version in inventory:
        installed.setdefault(_package_name(name), set()).add(_version(version))
    findings: set[tuple[str, str, str]] = set()
    unverified: set[tuple[str, str, str]] = set()
    withdrawn = 0
    for advisory in advisories:
        if not isinstance(advisory, dict):
            raise ValueError("Invalid OSV advisory record")
        advisory_id = advisory.get("id")
        if not isinstance(advisory_id, str) or not _ID.fullmatch(advisory_id):
            raise ValueError("Invalid OSV advisory ID")
        if advisory.get("withdrawn"):
            if not isinstance(advisory["withdrawn"], str):
                raise ValueError("Invalid OSV withdrawal timestamp")
            withdrawn += 1
            continue
        for affected in _entries(advisory, "affected"):
            if not isinstance(affected, dict):
                raise ValueError("Invalid OSV affected record")
            package = affected.get("package", {})
            if not isinstance(package, dict):
                raise ValueError("Invalid OSV package record")
            if package.get("ecosystem") != "PyPI":
                continue
            name = _package_name(package.get("name"))
            versions = {_version(v) for v in _entries(affected, "versions")}
            for version in installed.get(name, set()):
                item = (name, version, advisory_id)
                if version in versions:
                    findings.add(item)
                else:
                    # No PEP 440 range evaluation or version normalization. Even
                    # exact lists can omit equivalent PEP 440 spellings.
                    unverified.add(item)

    def records(items: set[tuple[str, str, str]]) -> list[dict[str, str]]:
        return [
            {"package": name, "version": version, "advisory_id": advisory_id}
            for name, version, advisory_id in sorted(items)
        ]

    return {
        "schema_version": 1,
        "coverage": "supplied_osv_pypi_advisories_exact_literal_versions_only",
        "advisories_read": len(advisories),
        "withdrawn_records_skipped": withdrawn,
        "package_versions_inspected": sum(len(items) for items in installed.values()),
        "exact_matches": records(findings),
        "applicability_unverified": records(unverified - findings),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("advisories", type=Path, help="Local OSV object or JSON array")
    args = parser.parse_args()
    try:
        advisories = _load_advisories(args.advisories)
        inventory, skipped = installed_inventory()
        report = build_report(inventory, advisories)
    except (OSError, ValueError, RecursionError):
        # Input paths, advisory free text, and file contents need not be exposed.
        print("Unable to read or validate the local advisory data.", file=sys.stderr)
        return 2
    report["distribution_records_skipped"] = skipped
    print(json.dumps(report, indent=2, sort_keys=True))
    if report["exact_matches"]:
        return 1
    if not advisories or skipped or report["applicability_unverified"]:
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
