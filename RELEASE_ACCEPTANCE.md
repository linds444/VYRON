# Milestones 7–15: release acceptance

Status: **not a release sign-off**. Record the exact commit and package SHA-256,
architecture, OS/WebView version, settings, model tag/digest and pass/fail/blocked
for each row. Keep evidence free of personal chats, clipboard contents, images
of people, credentials and absolute private paths. Cloud and CI checks do not
count as physical acceptance.

## Native matrix

Test on one physical Apple Silicon Mac and one physical Windows x64 machine.
Make an isolated OS account or disposable test profile for each scenario and
keep the existing user profile untouched. Use the same candidate commit on
both machines; don't substitute an older GitHub Actions download. Use
[development prerequisites](DEVELOPMENT.md). Build the macOS app with
`npm run tauri -- build --bundles app` and the Windows installer with
`npm run tauri -- build --bundles nsis` from `frontend`; CI packages and local
packages may differ in bundled sidecars. Keep the update feed disabled until
its identity is configured and verified.

| Milestone | Candidate acceptance |
| --- | --- |
| 7. Live Operator | In an allowlisted benign app, approve a visible action with an unambiguous target. Verify effect separately; deny if target disappears or focus changes. Pause mid-plan, test manual takeover, and verify there is no later action. Record whether the overlay is native or in-app. |
| 8. Actions | Test read/write on a dedicated disposable folder, then deny a sibling folder or link escaping the scope. Clipboard must be explicitly authorized, visible and absent from audit payloads. Demonstrate no duplicate side effects after timeout. |
| 9. Voice | Select actual mic and output; verify spoken response audibly, speech interruption, mute/stop, and active capture indicators. Test permission denial and device unplug. If continuous listening/wake word exists, verify it starts disabled and stays off after revoking consent or restarting. |
| 10. Vision | Use a synthetic document and a camera pointed at an inert target. Select and crop a deliberate region on each display; see approved snapshot before local vision inference. Confirm stop, permission revocation, and dialog close release capture. Do not call a nonempty response proof of vision quality. |
| 11. Security | Modify an app-owned test file, restart, and inspect change alert without document contents. Include unchanged, missing, permission-denied and nonregular-input cases. For signature validation use trust data of the native platform; never call a hash match publisher verification. |
| 12. AI Core | Record the selected model, backend, runtime-reported acceleration and fallback reason for each test task. Use both an installed specialist and a missing model. Record cold model load and warm time-to-first-token, throughput, host RSS and model memory. Verify actual Metal offload from runtime evidence; otherwise say unverified. |
| 13. Safety | Review permissions, try unknown/disallowed actions, stop mid-flow, reject stale approval, and check audit logs after restart for redacted outcomes. Verify recovery requires sound state and fresh approval; undo must not make an unapproved write. |
| 14. Performance and UI | Keyboard-only plus VoiceOver/Narrator; reduced motion, small/narrow layout, light/dark, DPI scaling, and monitors with mixed scale. Measure idle with no capture, then authorized usage, and compare CPU/RSS, battery and thermal behavior under same display and sample conditions. |
| 15. Packaging | Verify the installed app starts by double-click without an extra terminal, local model yields a response, and quitting releases app-owned processes. Repeat in a separate disposable upgrade profile. Signed distribution eligibility is separate below. |

### Upgrade

Use only a fixed synthetic export with a unique searchable phrase. In a
disposable profile install the prior version, import once, record the resulting
count, then upgrade. Repeat the import twice, assert no duplicate conversations,
search for the phrase, and restart to confirm it remains searchable. Keep the
prior package and backup the disposable profile before upgrade. If an OS trust
control blocks either installer, record the block; do not bypass it.

### Measurements and automated checks

For inferred response measurements use one cold start and 10 warm repetitions of
the same fixed prompt; report median and maximum, retained trial count, model
settings and repetitions, not a p99 from a tiny sample. Record time to interactive
window, first token, output tokens/second, and total duration separately.
Record five minutes of idle and five minutes of active CPU/RSS plus native power
and thermal indicators; distinguish screen/camera use from background idle.

With the diagnostics service running on loopback, run
`python scripts/verify_phase_one.py` and `python scripts/benchmark-center.py`.
The first exercises CPU/memory/process inspection and redacted Ruff findings;
the second times four diagnostics paths. Neither is a hardware or inference
benchmark. On an approved local model and configured local speech stack, the
optional verifier checks in-memory voice and a fixed image as described in
DEVELOPMENT.md, not physical devices.

## Signed distribution gate

- macOS: use an authorized Developer ID Application identity and accepted Apple
  team agreements. Check the built app with `codesign --verify --deep --strict`.
  Notarize via the authorized release workflow and retain the acceptance ID;
  validate the staple on the shipped artifact with `xcrun stapler validate`.
  Confirm Gatekeeper assessment on the downloaded candidate. See
  [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/).
- Windows: sign the installer and relevant bundled executables using the selected
  Authenticode identity with timestamping. Verify the actual downloaded file
  using `signtool verify /pa /v <installer.exe>` or
  `Get-AuthenticodeSignature -LiteralPath <path>` and check status, chain and
  expected signer. Signing is not SmartScreen reputation and Tauri update
  signatures are not Authenticode. See
  [Tauri Windows signing](https://v2.tauri.app/distribute/sign/windows/).
- Check package hashes, platform signature, and VYRON-specific updater key and
  feed independently. Never include key material or test secrets in artifacts.
  Do not enable or publish updates with an inherited upstream key. Missing signer,
  notarization, physical test, profile migration or permission proof means BLOCKED
  for release, not a pass from successful bundling alone.
