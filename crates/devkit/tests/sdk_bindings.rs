//! The JavaScript SDK ships copies of the TypeScript types it is built on
//! (`sdk/js/bindings/`), so that it type-checks once installed. Those generated from
//! uqlock/commons (`ipc`, `theme`) must be what the commons tag in use generates: this
//! test exports them again with ts-rs and compares every file. The others come from the
//! browser's `plugins` crate and UI page, which this repository cannot build; they are
//! listed by name and refreshed from the browser by hand.
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    reason = "a failing test should stop at the failing line"
)]

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use ts_rs::{Config, TS};

/// The copies of the types generated from the browser's `plugins` crate, in the same
/// directory as commons' (`ipc/bindings/`).
const FROM_THE_BROWSER: &[&str] = &[
    "Bindable.ts",
    "Binding.ts",
    "ChartKind.ts",
    "ChartSeries.ts",
    "Condition.ts",
    "Format.ts",
    "IconName.ts",
    "ImageFit.ts",
    "SelectOption.ts",
    "TestOp.ts",
    "TestValue.ts",
    "TextPart.ts",
    "TextValue.ts",
    "WidgetNode.ts",
];

fn copies() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../sdk/js/bindings/ipc/bindings")
}

fn names_in(dir: &Path) -> BTreeSet<String> {
    fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("cannot read {}: {e}", dir.display()))
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect()
}

#[test]
fn the_sdk_s_copies_of_commons_types_are_what_commons_generates() {
    let out = std::env::temp_dir().join(format!("devkit-bindings-{}", std::process::id()));
    let _ = fs::remove_dir_all(&out);
    // ipc and theme export to `../../ipc/bindings/` relative to the output directory.
    let cfg = Config::new().with_out_dir(out.join("a").join("bindings"));
    // Every commons type `sdk/js/src/wire.ts` imports, with the types they use.
    ipc::request::CallResult::export_all(&cfg).unwrap();
    ipc::request::Method::export_all(&cfg).unwrap();
    ipc::request::PluginRequest::export_all(&cfg).unwrap();
    ipc::request::Response::export_all(&cfg).unwrap();
    ipc::request::SuggestionRow::export_all(&cfg).unwrap();
    ipc::delivery::CommandContext::export_all(&cfg).unwrap();
    ipc::delivery::Delivery::export_all(&cfg).unwrap();
    ipc::delivery::SizeClass::export_all(&cfg).unwrap();
    ipc::delivery::Start::export_all(&cfg).unwrap();
    ipc::messages::LogLevel::export_all(&cfg).unwrap();
    theme::layout::LayoutNode::export_all(&cfg).unwrap();
    theme::layout::LayoutOp::export_all(&cfg).unwrap();
    theme::layout::LayoutTest::export_all(&cfg).unwrap();

    let generated_dir = out.join("ipc").join("bindings");
    let generated = names_in(&generated_dir);
    let copied: BTreeSet<String> = names_in(&copies())
        .into_iter()
        .filter(|name| !FROM_THE_BROWSER.contains(&name.as_str()))
        .collect();
    assert_eq!(
        copied, generated,
        "sdk/js/bindings/ipc/bindings does not hold exactly the commons types the SDK uses"
    );
    for name in &generated {
        assert_eq!(
            fs::read_to_string(copies().join(name)).unwrap(),
            fs::read_to_string(generated_dir.join(name)).unwrap(),
            "sdk/js/bindings/ipc/bindings/{name} differs from what the commons tag in use \
             generates: copy the file from that tag's crates/ipc/bindings"
        );
    }
    let _ = fs::remove_dir_all(&out);
}
