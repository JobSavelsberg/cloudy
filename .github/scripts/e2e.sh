#!/usr/bin/env bash
# Runs the Maestro flows on the CI emulator (called from the "E2E tests" job).
#
# Emulators on GitHub's runners sometimes stall just after boot or drop off adb mid-run
# ("device 'emulator-5554' not found"). When the flows fail, the whole suite gets one
# retry after reconnecting adb, and the retry shows up as a warning on the run, so real
# flakiness in the app or the flows stays visible.
set -uo pipefail

settle() {
  # Wait for the device, let boot finish, and close any "isn't responding" dialog.
  timeout 120 adb wait-for-device || return 1
  for _ in $(seq 1 30); do
    [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && break
    sleep 2
  done
  adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1 || true
  sleep 5
}

flows() {
  maestro test .maestro --format junit --output maestro-report.xml --test-output-dir maestro-output
}

settle || { echo "::error::Emulator not reachable"; exit 1; }
adb install -r android/app/build/outputs/apk/release/app-release.apk || exit 1

flows && exit 0

echo "::warning title=E2E retried::Flows failed on the first try; reconnecting adb and retrying once. See the log above for which flows."
adb devices
adb kill-server
adb start-server
settle || { echo "::error::Emulator is gone after the first try"; exit 1; }
adb install -r android/app/build/outputs/apk/release/app-release.apk || exit 1
flows
