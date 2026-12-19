# <img src="docs/icon.svg" width="42" alt=""> Krait · Rattle Bytes

**Read the whole field or leave the cursor where it was.**

Krait is a native [Rattle](https://github.com/anthropics/rattle) library for byte slices. Read unsigned integers in either byte order, borrow a payload, or skip a field. Pass an ordinary `usize` cursor. No allocation, unsafe code or input copying is needed.

**[Explore a packet ↗](https://machatter1.github.io/rattle-bytes/)** &nbsp;·&nbsp; [Import Krait](#import-krait) &nbsp;·&nbsp; [Read the contracts](src/lib.rt) &nbsp;·&nbsp; [Run the checks](#run-the-checks)

[![Stepping through a packet with Krait, including a truncated read](docs/demo.gif)](https://machatter1.github.io/rattle-bytes/)

## A failed read is recoverable

```rust
use rattle_bytes::{read_u8, read_u16_be, read_u32_le};

let bytes: &[u8] = &[0x12, 0x34, 0x56];
let mut pos = 0;
let wide = read_u32_le(bytes, &mut pos);  // None         pos = 0
let word = read_u16_be(bytes, &mut pos);  // Some(0x1234) pos = 2
let tail = read_u8(bytes, &mut pos);      // Some(0x56)   pos = 3
```

Each call commits separately. For a multi-field transaction, make a local copy of the cursor, read into that copy, then assign it back only after every field succeeds.

## Run a separate application

Start on x86-64 Linux with Bazel 9.3.1 and a trusted Rattle toolchain. [Set up the pinned version](docs/verification.md#toolchain) first. The following Bash commands expect `RATTLE_HOME/rattle/MODULE.bazel` to exist. Run them in an empty directory.

```sh
git clone https://github.com/MacHatter1/rattle-bytes.git
mkdir -p packet-reader/src
cp rattle-bytes/examples/consumer/{.bazelversion,MODULE.bazel,BUILD.bazel} packet-reader/
cp rattle-bytes/examples/consumer/src/main.rt packet-reader/src/
cd packet-reader
bazel build --override_module="rattle=$RATTLE_HOME/rattle" //:packet
bazel-bin/packet
```

The [application](examples/consumer/src/main.rt) has its own Bazel module. Its only source file is `main.rt`. A local dependency points to the sibling Krait checkout. The example reads a tag, a big-endian length, then a little-endian integer inside the payload. A second attempt uses a truncated frame.

```text
tag=7 length=4 value=305419896 next=7
truncated payload rejected at offset 3
```

## Import Krait

Add Krait to your application's [MODULE.bazel](examples/consumer/MODULE.bazel). Adjust the relative path to your checkout. Include the `rattle` dependency only once.

```python
bazel_dep(name = "rattle")
bazel_dep(name = "rattle_bytes", version = "0.1.0")
local_path_override(
    module_name = "rattle_bytes",
    path = "../rattle-bytes",
)
```

Add `"@rattle_bytes//:rattle_bytes"` to your target's `deps`. A complete [BUILD.bazel](examples/consumer/BUILD.bazel) for an executable looks like this.

```python
load("@rattle//bazel:rules.bzl", "rattle_binary")

rattle_binary(
    name = "packet",
    deps = [
        "@rattle_bytes//:rattle_bytes",
        "@rattle//library/std",
    ],
)
```

In your `.rt` file, import the operations you need. A fixed header can be followed by a borrowed variable-length payload.

```rust
use rattle_bytes::{read_u16_be, take_bytes};

fn payload(frame: &[u8]) -> Option<&[u8]> {
    let mut pos = 0;
    let size = read_u16_be(frame, &mut pos)?;
    take_bytes(frame, &mut pos, size as usize)
}
```

## API

The first argument is always `bytes: &[u8]`. Pass `pos: usize` to queries and `&mut pos` to consuming operations. A count is a `usize`.

| Call | Return type | On success |
| --- | --- | --- |
| `remaining(bytes, pos)` | `usize` | Bytes left, saturating at zero |
| `can_read(bytes, pos, n)` | `bool` | Checks the complete request without moving |
| `peek_u8(bytes, pos)` | `Option<u8>` | Reads one byte without moving |
| `skip(bytes, &mut pos, n)` | `bool` | Advances by exactly `n` |
| `take_bytes(bytes, &mut pos, n)` | `Option<&[u8]>` | Borrows the next `n` bytes and advances by `n` |
| `read_u8(bytes, &mut pos)` | `Option<u8>` | Advances by one |
| `read_u16_be`, `read_u16_le` | `Option<u16>` | Decodes two bytes and advances by two |
| `read_u32_be`, `read_u32_le` | `Option<u32>` | Decodes four bytes and advances by four |

The native build checked all ten function contracts, including the exact success values and cursor positions. A failed request returns `None` or `false` and preserves the cursor. A zero-byte request at the end succeeds. A position **past** the end fails even for a zero-byte request. Both positions report zero remaining bytes. Use `can_read(bytes, pos, 0)` to distinguish them.

## Run the checks

From the Krait checkout, use Python 3.10+ and the configured toolchain for a fresh external build.

```sh
python3 -B scripts/check_native.py
```

This builds the [native library](BUILD.bazel) as an external dependency, runs the [Rattle tests](tests/src/lib.rt) and checks the consumer's exact output. To work directly in the library, use these commands.

```sh
bazel build --override_module="rattle=$RATTLE_HOME/rattle" //:rattle_bytes
bazel test --override_module="rattle=$RATTLE_HOME/rattle" //tests:bytes_test
```

For quick feedback on another platform, use Python and a recent Rust compiler.

```sh
python3 -B scripts/check_portable.py
```

The portable replay erases contract syntax and runs the same bodies and assertions with integer overflow checks. Only the proof-enabled native build checks the contracts. The browser demo illustrates the API. [Verification scope and test domains](docs/verification.md) explain the differences.

## Try it in the browser

[Open Krait](https://machatter1.github.io/rattle-bytes/) or open [index.html](index.html) offline. Shorten the seven-byte packet to six. The length field still requests four bytes, so the payload read returns `None` and leaves the cursor at 3. Try **Short field** to watch a second cursor fail inside a successfully borrowed slice.

The JavaScript inspector compares matching inputs against **80 recordings** from the [native example](examples/traces/src/main.rt). Each recording includes every call, returned value and cursor position. An unmatched input is marked **Custom input · JS**. To compare the checked-in records with a new native build, run

```sh
bazel build --override_module="rattle=$RATTLE_HOME/rattle" //examples/traces:traces
python3 -B scripts/capture.py --check
```

The demo needs no installation. To work on it with Node 24+, run `npm test` for the model, then use `npm ci --ignore-scripts`, `npx playwright install chromium` and `npm run test:browser` to exercise the controls, mobile layouts and accessibility.

## See it in a working application

[Diamondback](https://github.com/MacHatter1/rattle-queue) uses Krait for binary job packets, Ribbon for command parsing and Coachwhip for simulator arguments. [Try to break the queue](https://machatter1.github.io/rattle-queue/).

Krait is an independent project under the [MIT license](LICENSE). Rattle is an unaudited research preview. Only run trusted code and build inputs.

---

[Three-step tour](https://machatter1.github.io/rattle-arcade/guide/#bytes/1) · [Rattle Field Guide](https://machatter1.github.io/rattle-arcade/guide/)
