#!/bin/sh
# Run from macOS with Xcode selected. This simulator build needs no signing team.
set -eu
cd "$(dirname "$0")"
plutil -lint Noxi/Info.plist Noxi/PrivacyInfo.xcprivacy Noxi.xcodeproj/project.pbxproj
xcodebuild -project Noxi.xcodeproj -scheme Noxi -configuration Debug \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
