"""Verify a trusted checkout and run a consumer outside its source tree."""

from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent.parent
EXAMPLE = ROOT / "examples/consumer"


def prepare(folder: Path) -> Path:
    # Only the external project's own files are copied. Its module override
    # resolves to the caller's checkout under the documented sibling name.
    (folder / "rattle-bytes").symlink_to(ROOT, target_is_directory=True)
    consumer = folder / "packet-reader"
    (consumer / "src").mkdir(parents=True)
    for file in [".bazelversion", "MODULE.bazel", "BUILD.bazel", "src/main.rt"]:
        shutil.copyfile(EXAMPLE / file, consumer / file)
    return consumer


def main() -> None:
    bazel = os.environ.get("BAZEL", "bazel")
    home = os.environ.get("RATTLE_HOME")
    flags = []
    if home:
        module = Path(home).resolve() / "rattle"
        if not (module / "MODULE.bazel").is_file():
            raise SystemExit("Expected RATTLE_HOME/rattle/MODULE.bazel")
        flags.append(f"--override_module=rattle={module}")
    with TemporaryDirectory(prefix="krait-consumer-") as tmp:
        folder = Path(tmp)
        consumer = prepare(folder)
        subprocess.run(
            [
                bazel, "--batch", f"--output_base={folder / 'build'}",
                "test", "--jobs=3", "--test_output=errors", "--build_tests_only=false",
                *flags, "//:packet", "@rattle_bytes//tests:bytes_test",
            ],
            cwd=consumer,
            check=True,
        )
        stdout = subprocess.check_output([consumer / "bazel-bin/packet"], cwd=consumer)
        if stdout != (EXAMPLE / "expected.txt").read_bytes():
            raise SystemExit(f"Unexpected packet output: {stdout!r}")
        print(stdout.decode("ascii"), end="")
    print("Krait imported and exercised from a separate Bazel module.")


if __name__ == "__main__":
    main()
