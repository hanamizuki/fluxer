#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Puts SoloCrew in place of Fluxer in the iOS app's system-facing text.

iOS reads the permission prompts, Siri and Shortcuts text, the screen
sharing notice and the names the share sheet and the broadcast picker show
straight from Info.plist and the String Catalogs, so unlike the in-app text
there is no place to swap the name at run time. Run this after taking upstream
app changes; it only touches values, never the keys the Swift code looks up.
With --check it changes nothing and fails if anything is left to do
(fork/ios-ota.sh runs that before building).
"""
import json
import re
import sys
from pathlib import Path

runner = Path(__file__).resolve().parent.parent / "flutter_client/ios/Runner"
check = sys.argv[1:] == ["--check"]
pending = []


def rebrand(text, where):
    if "Fluxer" in text:
        pending.append(where)
    return text.replace("Fluxer", "SoloCrew")


def values(node, where):
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "value" and isinstance(value, str):
                node[key] = rebrand(value, where)
            else:
                values(value, where)


plist = runner / "Info.plist"
text = re.sub(
    r"(<key>(NS\w+UsageDescription)</key>\s*<string>)([^<]*)",
    lambda m: m.group(1) + rebrand(m.group(3), f"{plist.name} {m.group(2)}"),
    plist.read_text(encoding="utf-8"),
)
if not check:
    plist.write_text(text, encoding="utf-8")

# The extensions' catalogs localize their display names, which win over the project file's.
catalogs = [runner / "InfoPlist.xcstrings", runner / "Localizable.xcstrings"]
catalogs += [runner.parent / name / "InfoPlist.xcstrings" for name in ("ShareExtension", "BroadcastExtension")]
for catalog in catalogs:
    data = json.loads(catalog.read_text(encoding="utf-8"))
    for key, entry in data["strings"].items():
        # A key Xcode has just extracted has no localizations yet; its English is the key itself.
        locs = entry.get("localizations", {})
        values(locs, f"{catalog.parent.name}/{catalog.name} {key}")
        # A key that is its own English text has no "en" entry; English needs one too.
        if "Fluxer" in key and "en" not in locs:
            locs["en"] = {"stringUnit": {"state": "translated", "value": rebrand(key, f"{catalog.name} {key} (en)")}}
            entry["localizations"] = dict(sorted(locs.items()))
    if not check:
        # Xcode's own formatting, so the diff shows only the changed values.
        catalog.write_text(
            json.dumps(data, ensure_ascii=False, indent=2, separators=(",", " : ")) + "\n",
            encoding="utf-8",
        )

if check and pending:
    print("iOS text still says Fluxer; run fork/ios-brand-strings.py:", *sorted(set(pending)), sep="\n  ", file=sys.stderr)
    sys.exit(1)
print(f"{len(pending)} values rebranded" if not check else "iOS text says SoloCrew")
