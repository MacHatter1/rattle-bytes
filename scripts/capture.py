"""Export exact trace records produced by the native example."""

import argparse
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "web" / "traces.js"


def module(records):
    return "globalThis.NATIVE_TRACES = " + json.dumps(
        records, ensure_ascii=False, indent=2, allow_nan=False
    ) + ";\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path, nargs="?",
                        default=ROOT / "bazel-bin" / "examples" / "traces" / "traces")
    parser.add_argument("--check", action="store_true", help="Fail if the checked-in recording differs")
    args = parser.parse_args()
    records = json.loads(subprocess.check_output([str(args.binary.resolve())], timeout=60))
    if not isinstance(records, list) or len(records) != 80:
        parser.error("unexpected number of native traces")
    source = module(records)
    if args.check:
        if TARGET.read_text(encoding="utf-8") != source:
            parser.error("web/traces.js differs from the native recording")
        print(f"Matched {len(records)} native traces")
    else:
        TARGET.write_text(source, encoding="utf-8")
        print(f"Wrote {len(records)} native traces to web/traces.js")


if __name__ == "__main__":
    main()
