# VYRON native acceptance preview

This branch extends the milestones 7–15 review commit. It is not a production release. Existing Codex milestones 1–6 are the baseline, not a claim of new physical validation.

## What to verify
- **7–8 Operator:** On both platforms start in Observe, confirm a press requires Assisted and individual OS approval, deny, then approve one Calculator 7 action. Only a changed, uniquely identified Calculator display qualifies. On macOS test the approved fixed sample in a new unsaved TextEdit document, and a separate approved TextEdit scroll with one standard window. Pick a document you created for testing and close without saving. Exercise stop and manual takeover. Do not assume an output on a localized UI or on a platform with a different accessibility tree. This is not arbitrary visual targeting or Windows general input.
- **9 Voice:** Check permission denial, explicit activation, opt-out and stop/discard on hidden or unfocused windows. Verify the speaker and mic on actual hardware in a disposable profile. Do not treat automatic follow-on turns as background wake-word support.
- **10 Vision:** Start an opt-in rolling observation on camera and separately a picked screen/window. Verify the live indicator and that Stop, hide or screen-share revoke releases tracks. Compare the local change indicator against an obvious frame change. No continuous model interpretation or visual actions in this mode.
- **11–13 Security, Core, policy:** Verify local dependency reports cover only the supplied, dated advisory snapshot, and require separate authorization for publishing any diagnostics to others. Recheck opted-in file watch and explicitly selected local task routing. App-wide inherited-tool permissions and comprehensive model lifecycle management remain open.
- **14 UI:** Try keyboard-only use, narrow layout, 125%/200% scaling and two displays. Verify on-device performance separately from a frontend build.
- **15 Packaging:** Match installer and checkout to the recorded commit before clean-install and upgrade checks. See [release acceptance](RELEASE_ACCEPTANCE.md) for synthetic chat migration and both signing policies.

## Preview packaging workflow
The dedicated desktop acceptance workflow uses an Apple Silicon runner and a Windows x64 runner. It has read-only repository permissions, runs desktop tests, and uploads only development packages/checksums for the candidate commit. It does not dispatch the production release workflow or sign with production identities. A preview run must be inspected on its exact SHA before calling a package built. Use a matching checkout and local prerequisites for app launch checks; these are not standalone, signed production bundles. Do not bypass macOS Gatekeeper or Windows trust prompts.

Official references: [GitHub runner architecture](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/), [Tauri Windows signing](https://v2.tauri.app/distribute/sign/windows/).

## Integrated offline checks
Linux: 209 frontend tests, a production frontend build, 137 targeted server/security tests, and three standalone Rust action-table tests passed. The Rust test executable checks policy and planning, not AppleScript, Windows UI Automation, or the Tauri runtime on target devices. Foreground hands-free conversation requires the approved on-device chat route, faster-whisper, and an OS speech synthesis voice flagged as local.
