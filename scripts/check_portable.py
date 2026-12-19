"""Run the same function bodies and test cases under rustc. This is not a proof."""

from __future__ import annotations

import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parent.parent
RUSTC = os.environ.get("RUSTC", "rustc")


def executable_source(source: Path) -> str:
    """Erase the Rattle-only declarations used in this project, never edit bodies."""
    text = source.read_text(encoding="utf-8")
    text = text.replace("#![dialect(Rust)]\n", "")
    text = text.replace("#[total]\n", "")
    text = re.sub(r"^ghost \{ [^{}\n]+ \};\n", "", text, flags=re.M)
    text = re.sub(r"^    ensures(?: \w+)? \{[^{}]+\}\n", "", text, flags=re.M)
    if any(line.lstrip().startswith(("requires ", "ensures ", "ghost ")) for line in text.splitlines()):
        raise ValueError(f"Unexpected contract format in {source}")
    return text


def main() -> None:
    with TemporaryDirectory(prefix="krait-portable-") as tmp:
        build = Path(tmp)
        flags = [RUSTC, "--edition=2021", "-Dwarnings", "-C", "overflow-checks=yes"]
        lib = build / "librattle_bytes.rlib"
        (build / "lib.rs").write_text(executable_source(ROOT / "src/lib.rt"), encoding="utf-8")
        subprocess.run(
            [*flags, "--crate-name", "rattle_bytes", "--crate-type=lib", "lib.rs", "-o", lib],
            cwd=build,
            check=True,
        )
        for name, source, extra in [
            ("reader_tests", ROOT / "tests/src/lib.rt", ["--test"]),
            ("packet", ROOT / "examples/consumer/src/main.rt", []),
        ]:
            path = build / f"{name}.rs"
            path.write_text(executable_source(source), encoding="utf-8")
            binary = build / (name + (".exe" if os.name == "nt" else ""))
            subprocess.run(
                [*flags, "--extern", f"rattle_bytes={lib}", *extra, path, "-o", binary],
                cwd=build,
                check=True,
            )
            if name == "reader_tests":
                subprocess.run([binary], cwd=build, check=True)
            else:
                output = subprocess.check_output([binary], cwd=build, text=True)
                expected = (ROOT / "examples/consumer/expected.txt").read_text(encoding="utf-8")
                if output != expected:
                    raise SystemExit(f"Unexpected packet output: {output!r}")
                print(output, end="")
    print("Portable replay passed. Native contracts require the Rattle build.")


if __name__ == "__main__":
    main()
