# VYRON offline dependency report

Run in the **same Python environment** as the VYRON backend:

```bash
python -m openjarvis.security.dependency_report /path/to/advisories.json
```

Pass a local file containing one OSV advisory object or a JSON array of such
objects. Supply a trusted, current snapshot; VYRON does not download, verify
provenance of, or update this file for you. The command opens no network
connections, imports none of the inspected dependencies, and emits no package
paths, advisory descriptions, or payloads. Output is deterministic for the
same metadata and advisory input.

- **Exit 1:** one or more exact installed version strings matched published
  impacted version strings in supplied, non-withdrawn PyPI advisory records.
- **Exit 3:** no exact matches, but applicability remains undetermined for at
  least one record, some distribution metadata was skipped, or the input was
  empty.
- **Exit 2:** arguments or input file could not be read or validated.
- **Exit 0:** no exact matches or unverified records for this input. This is
  **not a clean bill of health**; missing advisories, stale snapshots, OSV range
  semantics, and non-Python dependencies are not covered.

The report is on demand. It does not execute exploit checks, automatically
remediate findings, evaluate PEP 440 version ranges or equivalent spellings,
or inspect Rust and JavaScript packages.
