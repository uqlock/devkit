# devkit

Tools for people who write plugins, widgets and themes for the Nyzuri browser
([uqlock/browser](https://github.com/uqlock/browser)):

- `devkit`, a command-line tool that writes a plugin project from a template, builds and
  checks it, makes and rotates publisher keys, and packs a plugin into a package and signs
  it (`crates/devkit`).
- The JavaScript SDK, npm package `@uqlock/widgets` (`sdk/js`): widgets and theme layouts
  written in JSX and compiled into the browser's widget files and `theme.json` layouts,
  plugin logic bundled for the browser's JavaScript plugin host, and a test harness for
  that logic.
- A demo plugin with a logic widget written in JSX (`examples/plugins/demo-counter`).

Every format, signature and check comes from the `package` crate of
[uqlock/commons](https://github.com/uqlock/commons), the same code the browser verifies
packages with. Marketplaces are kept with
[marketmaker](https://github.com/uqlock/marketmaker).

## Status

Pre-release. The SDK is published on npm as
[`@uqlock/widgets`](https://www.npmjs.com/package/@uqlock/widgets); the CLI (crate
0.0.1) is not on crates.io: install it from a checkout.

## Install

Prerequisites: Rust through `rustup` (the toolchain in `rust-toolchain.toml` is selected
automatically), Node.js 22.12 or newer for JavaScript projects, and the
`wasm32-unknown-unknown` target for Rust projects
(`rustup target add wasm32-unknown-unknown`).

```sh
cargo install --locked --path crates/devkit
npm --prefix sdk/js ci
```

## Usage

```sh
devkit new hello --id org.example.hello --template js-widget   # or wasm-rust
npm --prefix hello install --save-dev @uqlock/widgets         # js-widget only
devkit build hello              # writes hello/dist
devkit check hello/dist
devkit key new publisher.key    # asks for a passphrase; --passphrase-file <file>
devkit pack hello/dist          # writes <id>-<version>.nlplugin, not signed yet
devkit sign --key publisher.key org.example.hello-0.1.0.nlplugin
devkit key show publisher.key   # the key's fingerprint
devkit key rotate --old old.key --new new.key --id org.example.hello --out key-rotation.json
```

`devkit` with no arguments prints the full usage. Passphrases never come from the command
line: from a file given with `--passphrase-file`, or typed at the terminal without echo.
Keep the key file and its passphrase safe: a lost key cannot be rotated.

`devkit build` warns when JavaScript logic refers to a global the browser's plugin host
does not define (`setTimeout`, `console`, `fetch`, `URL`, `TextEncoder`, ...): such code
throws when it runs. The SDK's `log`, `net.fetch` and timers take their place. Settings
schemas (`contributes.settings`) are checked by the browser at install, not by `check`.

### Covers and screenshots

A marketplace can show a cover and up to six screenshots for a plugin. They are not
part of the package, and `devkit` does not pack them: `build` copies only the files the
manifest names. Keep them beside the project (for example in `listing/`, with a
`listing.toml` naming them), and hand them to the marketplace: to its maintainer, who
signs them with `marketmaker add --media` or `marketmaker media set`, or, for the
official marketplace, as `[cover]` and `[[screenshots]]` in your plugin file, hosted
next to your package. The rules (PNG, JPEG or WebP; a 16:9 cover of 960 to 3840 pixels
wide and at most 1 MiB; screenshots from square to 21:9, at most 2 MiB, each with a
caption) are in marketmaker's README, which checks them. Show the plugin itself: crops
of the browser's screen with the plugin at work.

The design documents the SDK's sources cite as `docs/...` (the widget vocabulary, the
plugin host's API) are in the browser's repository.

## Build and test

```sh
npm --prefix sdk/js ci                        # the SDK's dependencies (no install scripts)
npm --prefix sdk/js run check                 # type-check the SDK
npm --prefix sdk/js test                      # the SDK's golden and runtime tests
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test                                    # builds both templates and the demo
```

`cargo test` needs Node, the SDK's dependencies and the `wasm32-unknown-unknown` target,
and fails saying what is missing.

## Releasing the SDK

1. Set the new version in `sdk/js/package.json` (and its lockfile, with
   `npm --prefix sdk/js version <version> --no-git-tag-version`), commit, and push to `main`.
2. Tag that commit `sdk-v<version>` and push the tag. The `Publish the SDK` workflow
   (`.github/workflows/publish-sdk.yml`) checks that the tag names the package's
   version, runs the SDK's checks and tests, and stages the package on npm. A version
   with a hyphen is staged under the `next` tag instead of `latest`.
3. A maintainer reviews the staged version on npmjs.com (Staged Packages) or with
   `npm stage view`, and approves it with `npm stage approve <stage-id>`; both ask for
   two-factor authentication. Nothing is public before that.

The workflow holds no token: npm trusts it through trusted publishing. On npmjs.com the
package's trusted publisher is GitHub Actions, owner `uqlock`, repository `devkit`,
workflow `publish-sdk.yml`, allowed to stage, and the package's publishing access
requires two-factor authentication and disallows tokens.

## Security

Report vulnerabilities as described in the browser's
[SECURITY.md](https://github.com/uqlock/browser/blob/main/SECURITY.md), not in public
issues.

## Licence

Licensed under either of the [Apache License, Version 2.0](LICENSE-APACHE) or the
[MIT licence](LICENSE-MIT), at your option. Unless you state otherwise, any contribution
you submit for inclusion is dual-licensed as above, without any additional terms or
conditions.
