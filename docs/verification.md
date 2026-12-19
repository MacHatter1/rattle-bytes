# Native contracts and executable checks

## Toolchain

Krait targets [Rattle revision 3237c14](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56). Use x86-64 Linux with AVX2, GCC, Bazel 9.3.1 or Bazelisk installed as `bazel`, and network access for Bazel dependencies. Upstream recommends at least 16 GiB of RAM for a prebuilt compiler. A cold build also verifies library dependencies, which can take considerably longer than checking Krait alone.

Follow [the upstream bootstrap instructions](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md#building-from-source) to build the compiler yourself. Set `RATTLE_HOME` to the root of that checkout, one level above the `rattle` folder.

If you trust the unofficial [rattle-tools community release 0.1.0](https://github.com/rattle-tools/rattle-toolchain/releases/tag/v0.1.0), the following Bash commands check its archive digest and the packaged file manifest without changing your global Bazel configuration.

```bash
set -euo pipefail
archive=rattle-0.1.0-linux-x86_64.tar.gz
tools=$(mktemp -d)
curl -fL "https://github.com/rattle-tools/rattle-toolchain/releases/download/v0.1.0/$archive" -o "$tools/$archive"
(
  cd "$tools"
  echo "94dc2f19f27feeee0e90350d67dbfc0f532b18d9d28e5c50a3641145bb983963  $archive" | sha256sum -c -
  tar -xzf "$archive"
  cd rattle-0.1.0-linux-x86_64
  sha256sum --quiet -c SHA256SUMS
)
export RATTLE_HOME="$tools/rattle-0.1.0-linux-x86_64"
test -f "$RATTLE_HOME/rattle/MODULE.bazel"
```

Run [the consumer example](../README.md#run-a-separate-application) in the same shell. The commands pass the override for Rattle explicitly. Krait itself is loaded through a local checkout. Its module version identifies the dependency in Bazel. No package registry is involved. Pin the checkout to a reviewed commit for reproducible builds.

## What the library promises

On 19 December 2026 the native compiler accepted Krait’s contracts, theorem and typing stages on x86-64 Linux with the checksum-pinned community compiler above. The compiler executable SHA-256 was `f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0`.

The ten public functions are marked `#[total]`. None has a caller precondition. A consuming operation of width `n` starting at `p` must satisfy exactly one branch.

| Mathematical condition | Returned result | Next cursor |
| --- | --- | --- |
| `p + n ≤ length` | Exact decoded value, matching subslice, or `true` | `p + n` |
| `length < p + n` | `None` or `false` | `p` |

The addition in the contract is mathematical. Computing `p + n` before validating the request could overflow a machine integer. The [implementation](../src/lib.rt) first rejects positions beyond the buffer, then compares the width with `bytes.len() - p`. Only a successful request reaches the addition.

The contract for `read_u16_be` fixes the decoded value at `256 × first + second`. Its little-endian counterpart reverses the weights. The four-byte contracts use all four powers of 256. The `get_or` defaults in the formulas are irrelevant on the success branch because each referenced element is in bounds.

The `take_bytes` contract describes the selected contents through the mathematical operations `take` and `drop`. Its zero-copy implementation returns a borrowed slice via `split_at`. No cost bound or allocation theorem is claimed. The [default proof tactic](../proofs/Lib.antt) includes the upstream list-element rules. The [library target](../BUILD.bazel) adds no axioms or proof exclusions.

## Executable tests

The [seven tests](../tests/src/lib.rt) exercise all ten public functions.

| Domain | Coverage |
| --- | --- |
| Single byte | All 256 values at offset one, followed by an EOF read |
| Two bytes | All 65,536 ordered pairs in both byte orders at offset one |
| Four bytes | 65,536 deterministic byte patterns in both orders, plus all ones and all zeros |
| Truncation | Insufficient input for either width and an offset already past EOF |
| Cursor arithmetic | 900 combinations of length 0–8, start 0–9 and request 0–9 |
| Machine limits | `usize::MAX` as a cursor and as a requested count |
| Retry | An unsuccessful four-byte read followed by two successful smaller reads |

The integer comparisons use the standard library's byte conversions. The finite four-byte sweep samples the full domain of 4,294,967,296 values.

The [native check](../scripts/check_native.py) copies only the example's build files and application source to a fresh temporary directory. A sibling symlink points to this checkout. The imported target remains `@rattle_bytes//:rattle_bytes`. Both the tests and the example use Rattle's Rust dialect for their assertions and printing. Printed text and packet semantics are checked at runtime.

The [portable replay](../scripts/check_portable.py) compiles an isolated Rust library and links both the tests and the consumer against it. The script supports only the syntax used by this project. It cannot verify AnTT, Bazel dependency resolution or the emitted Rattle executable.

## Limits

Krait reads contiguous, immutable in-memory slices. Callers own framing, higher-level validation, error messages, resource limits and rollback across multiple operations. Supply a bounded subslice to confine a nested parser. A caller can pair a cursor with the wrong slice or interpret the right bytes with the wrong endianness.

The [Rattle threat model](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md) describes the trusted components and known gaps. A passing build relies on that toolchain and its inputs. Checksums identify the files used. Use trusted projects and private caches.
