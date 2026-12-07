//! The browser's checks on the JavaScript SDK's output: every layout the SDK's golden
//! tests expect (`sdk/js/test/layouts/*.layout.json`) must pass them as it is. The
//! SDK's tests compare its output with the same files, so a layout the SDK produces and
//! the browser refuses fails one of the two. Among them is a copy of the browser's own
//! layout, which must be the one the `theme` crate ships.

use std::path::{Path, PathBuf};
use theme::layout::Layout;

fn fixtures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../sdk/js/test/layouts")
}

#[test]
fn every_layout_the_sdk_is_expected_to_produce_passes_the_checks() {
    let fixtures = fixtures();
    let entries = std::fs::read_dir(&fixtures)
        .unwrap_or_else(|e| panic!("cannot read {}: {e}", fixtures.display()));
    let mut layouts = 0;
    for entry in entries {
        let path = entry.unwrap().path();
        if !path.to_string_lossy().ends_with(".layout.json") {
            continue;
        }
        let text = std::fs::read_to_string(&path).unwrap();
        if let Err(e) = Layout::parse(&text) {
            panic!("{}: {e}", path.display());
        }
        layouts += 1;
    }
    // At least the theme layout beside the browser's own.
    assert!(
        layouts >= 2,
        "only {layouts} layouts found in {}",
        fixtures.display()
    );
}

#[test]
fn the_sdk_s_copy_of_the_browser_layout_is_the_one_the_theme_crate_ships() {
    let path = fixtures().join("default.layout.json");
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|e| panic!("cannot read {}: {e}", path.display()));
    assert_eq!(
        Layout::parse(&text).unwrap(),
        theme::builtin::default_layout().unwrap(),
        "{} is not the browser's layout of the theme crate in use: copy \
         crates/theme/layouts/default.json of that uqlock/commons tag over it",
        path.display()
    );
}
