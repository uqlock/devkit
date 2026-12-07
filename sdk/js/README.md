# @uqlock/widgets

The JavaScript SDK for plugins of [Nyzuri Browser](https://github.com/uqlock/browser):
widgets and theme layouts written in JSX, and plugin logic written in TypeScript.

- A **static widget** uses only literals, bindings to `data` and `config`, `<For>`,
  `<Show>`, `<Switch>` and actions named by string. The build compiles it into the
  widget file the browser reads; no code of the plugin runs.
- A **logic widget** uses hooks and event handlers, and runs in the browser's plugin
  host.
- **Plugin logic** (`logic()`, `onOmniboxInput`, `onCommand`, `request`, ...) answers
  the browser's events and makes requests within the plugin's granted capabilities.
- **Theme layouts** (`@uqlock/widgets/layout`) compile into the layouts of
  `theme.json`.

## Use

Projects are created and built with [devkit](https://github.com/uqlock/devkit):

```sh
devkit new hello --id org.example.hello --template js-widget
npm --prefix hello install --save-dev @uqlock/widgets
devkit build hello
```

The package ships TypeScript sources and is meant to be bundled: `devkit build`
bundles it with esbuild. To type-check a project against it, use
`"moduleResolution": "bundler"` and `"allowImportingTsExtensions": true` in
`tsconfig.json`; the generated protocol types import each other without file
extensions, which `nodenext` resolution rejects.

`@uqlock/widgets/testing` loads a plugin's logic in Node for unit tests.

## License

Licensed under either of [Apache License, Version 2.0](LICENSE-APACHE) or
[MIT license](LICENSE-MIT) at your option.
