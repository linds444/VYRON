"""Offline tests: all dependency metadata and advisory records are synthetic."""

from __future__ import annotations

import json

import pytest

from openjarvis.security import dependency_report as dep


def advisory(advisory_id="TEST-1", versions=(), ecosystem="PyPI", **fields):
    return {
        "id": advisory_id,
        "affected": [
            {
                "package": {"ecosystem": ecosystem, "name": "Sample_Pkg"},
                "versions": list(versions),
                "ranges": [{"type": "ECOSYSTEM", "events": [{"introduced": "0"}]}],
            }
        ],
        **fields,
    }


def test_exact_matches_are_deterministic_deduplicated_and_redacted():
    inventory = [("sample.pkg", "1.2"), ("different", "3.0"), ("sample-pkg", "1.2")]
    records = [
        advisory("TEST-9", ["1.2"], details="do not disclose"),
        advisory("TEST-1", ["1.2"], ecosystem="npm"),
        advisory("TEST-2", ["1.2"], withdrawn="2026-01-01T00:00:00Z"),
        advisory("TEST-9", ["1.2"]),
        advisory("TEST-9", ["1.3"]),
    ]
    report = dep.build_report(inventory, records)
    assert report == dep.build_report(inventory[::-1], records[::-1])
    assert report["exact_matches"] == [
        {"package": "sample-pkg", "version": "1.2", "advisory_id": "TEST-9"}
    ]
    assert report["applicability_unverified"] == []
    assert report["withdrawn_records_skipped"] == 1
    assert report["package_versions_inspected"] == 2
    assert "do not disclose" not in json.dumps(report)


def test_range_only_or_different_literal_is_unverified():
    report = dep.build_report(
        [("sample-pkg", "1.2.0")],
        [advisory("TEST-1"), advisory("TEST-2", ["1.2"])],
    )
    assert not report["exact_matches"]
    assert [r["advisory_id"] for r in report["applicability_unverified"]] == [
        "TEST-1",
        "TEST-2",
    ]


@pytest.mark.parametrize(
    "data", [None, {"id": "\nother"}, {"id": "X", "affected": None}]
)
def test_invalid_input_rejected(data):
    with pytest.raises(ValueError):
        dep.build_report([], [data])


def test_cli_exit_status_and_no_path_exposure(tmp_path, monkeypatch, capsys):
    path = tmp_path / "private-path.json"
    monkeypatch.setattr(
        dep, "installed_inventory", lambda: ([("sample-pkg", "1.2")], 0)
    )
    monkeypatch.setattr(dep.sys, "argv", ["dependency_report", str(path)])
    for expected, payload in [
        (0, advisory(ecosystem="npm")),
        (1, advisory(versions=["1.2"])),
        (3, []),
        (3, advisory()),
        (2, {"id": "X", "affected": None}),
    ]:
        path.write_text(json.dumps(payload), encoding="utf-8")
        assert dep.main() == expected
        capture = capsys.readouterr()
        assert "private-path" not in capture.out + capture.err


def test_bounded_regular_input(tmp_path, monkeypatch):
    monkeypatch.setattr(dep, "_MAX_BYTES", 4)
    path = tmp_path / "oversize.json"
    path.write_text("[" + " " * 4 + "]", encoding="utf-8")
    with pytest.raises(ValueError):
        dep._load_advisories(path)
    with pytest.raises(ValueError):
        dep._load_advisories(tmp_path)
