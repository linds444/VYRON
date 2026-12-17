# VYRON Workspace Expansion Preview

This branch is an opt-in development preview, not a signed release. It extends
the native acceptance preview without modifying the production branch.

## Acceptance pass

Use the exact source SHA recorded in each development artifact. Run on one
physical Apple Silicon Mac and one physical Windows PC using a non-admin
account. Use test files, a test camera scene and an empty editor; do not expose
credentials or documents in logs, screenshots or acceptance evidence.

1. **Code.** Open Code from the rail or via Ctrl/Command+K. Import a single
   JavaScript or TypeScript file. Compile a valid file and export the emitted
   JavaScript; no program should run. Change the input to invalid syntax and
   verify diagnostics replace the previous output. Try a local AI suggestion
   on non-sensitive source; verify that editing does not occur until accepted
   and that Undo works on an untouched applied suggestion. Try opening a large
   or unsupported file and leaving the tab while work is pending.
2. **Live Operator.** In Observe mode, a mutation must be blocked. In Assisted
   mode, approve only one fixed action. With Calculator, check the expected
   control and value. On Windows, try one blank English Untitled stock Notepad
   window and focus its editor within the stated time; confirm fixed text,
   then test scrolling separately in a scrollable document. Test macOS TextEdit
   equivalents. Try wrong focus, an ambiguous window, denial, and emergency
   Stop. A mismatched target must not receive input. Record verified readback
   rather than assuming an approval was successful.
3. **Voice.** Enable hands-free and the wake phrase explicitly. Say an unrelated
   sentence, then “Hey VYRON” and a test request. Test playback interruption and
   verify the mic does not record during speech. Test both ordinary and opted-in
   visible unfocused behavior. Minimize, leave the tab, revoke permission or
   click Stop; the mic must shut off.
4. **Vision.** Select a single camera or an OS-picked display. Review a frame
   and approve a local-model question for that frame. Repeat with a new frame
   and a JPEG/PNG test document. Verify no auto-submission and no continuation
   after expiry, tab navigation, revocation or Stop. Disconnect the local model
   and confirm that there is no cloud fallback.
5. **Security and AI Core.** Watch a small explicit test file, change it,
   navigate across tabs and then stop the watch. Verify revocation and the
   absence of source contents in persisted alerts. Pick a known signed app and
   an unsigned test binary in Application Signature, keeping networking off.
   The check does not launch either app or prove reputation or notarization.
   Review running model status,
   warm a known local model and unload it; verify against the local inventory.
6. **Accessibility and two displays.** Use only the keyboard to reach the
   workspace, switch tabs, review an approval, and invoke Stop. Repeat with a
   screen reader, 200% zoom, reduced motion, and two displays at different
   scaling factors. Choose each display separately in Vision. Move the app
   between displays and verify focus and capture stay with the selected target
   and nothing appears on a different display without approval.
7. **Performance.** On each device record processes and hardware, idle and
   active CPU/RAM, model warm latency, answer latency, and battery/thermal
   trends for equivalent workloads. Compare a visible versus hidden view;
   the dashboard refresh must stop while hidden. Record the sample size and
   the exact source SHA. Do not substitute cloud runner figures for native
   hardware measurements.

## Boundaries

The Operator uses app-specific checked actions, not arbitrary screen clicks or
keystrokes. Voice is not an always-listening tray service and does not stream
transcripts or detect spoken interruptions during TTS. Vision is a review and
ask flow, not automatic continuous model inference. The compiler checks and
transpiles a single file; it does not run code, install dependencies or build a
multi-file project. Installer signing, multi-monitor, battery and real-device
acceptance are separate from automated unit tests.

The signature verifier follows the [Apple code signing API](https://github.com/apple-oss-distributions/Security/blob/main/OSX/libsecurity_codesigning/lib/CSCommon.h)
and [Microsoft WinTrust offline flags](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/ns-wintrust-wintrust_data).
It does not release-sign VYRON, consult online revocation services, or make a
security assessment about the selected application.
