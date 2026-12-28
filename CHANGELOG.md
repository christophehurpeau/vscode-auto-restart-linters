# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [2.2.0](https://github.com/christophehurpeau/vscode-auto-restart-linters/compare/v2.1.1...v2.2.0) (2026-12-28)

### Features

* add support for ignored folders in auto-restart configuration

### Bug Fixes

* **deps:** refresh parse5 ([#6](https://github.com/christophehurpeau/vscode-auto-restart-linters/issues/6))

## [2.1.1](https://github.com/christophehurpeau/vscode-auto-restart-linters/compare/v2.1.0...v2.1.1) (2026-11-03)

### Bug Fixes

* shrink icon under the Marketplace 1 MB limit

## [2.1.0](https://github.com/christophehurpeau/vscode-auto-restart-linters/compare/v2.0.2...v2.1.0) (2026-11-03)

### Features

* skip restarts when oxlint, oxfmt, tsgo or tsrs already watch their config, references [microsoft/typescript-go#1505](https://github.com/microsoft/typescript-go/issues/1505)

## 2.0.0 (2026-05-27)

* Add support for OXLint (`oxc.oxc-vscode`, command `oxc.restartServer`)
* Add support for OXFmt (`oxc.oxc-vscode`, command `oxc.restartServerFormatter`)
* Add support for tsgo / TypeScript Native Preview (`TypeScriptTeam.native-preview`, command `typescript.native-preview.restart`)
* Add dedicated shared watcher for `package.json` and lockfiles — restarts all enabled servers
* New `monitorFilesFor*` tri-state for all servers: `true` (monitor + warn if missing), `"auto-detect"` (monitor + silent skip), `false` (disabled)
* All servers default to `"auto-detect"`
* Add `pnpm-lock.yaml` to default shared globs

### 0.0.6 (2024-09-03)
* Add development guidelines ([#12](https://github.com/neotan/vscode-auto-restart-typescript-eslint-servers/pull/12))
* Support multiple globs in config ([#11](https://github.com/neotan/vscode-auto-restart-typescript-eslint-servers/pull/11)) - Thanks to [@j4k0xb](https://github.com/j4k0xb)

### 0.0.5 (2023-07-20)
* Add notification toggles when server restart ([#1](https://github.com/neotan/vscode-auto-restart-typescript-eslint-servers/issues/1) & [#5](https://github.com/neotan/vscode-auto-restart-typescript-eslint-servers/issues/5))
* Fix files monitoring bug ([#6](https://github.com/neotan/vscode-auto-restart-typescript-eslint-servers/issues/6))

### 0.0.4 (2023-07-18)
* Fix `eslintrc` glob pattern typo ([@kentcdodds](https://github.com/kentcdodds) in [#2](https://github.com/neotan/vscode-auto-restart-typescript-eslint-servers/pull/2))
* Add auto publishing GitHub Action

### 0.0.3 (2023-01-30)
Update icon

## 0.0.2 (2023-01-08)
* Add file monitoring for TypeScript (glob: `**/tsconfig.{json,app.json,app.js,js,ts}`) 
* Add file monitoring for ESLint (glob: `**/.eslintrc.{js,cjs,yaml,yml,json}}`)
* Add toggle commands (`ctrl + shift + p`)
  * `Enable: Auto Restart TypeScript Server`
  * `Disable: Auto Restart TypeScript Server`
  * `Enable: Auto Restart ESLint Server`
  * `Disable: Auto Restart ESLint Server`

### 0.0.1 (2023-01-07)
* Initial release
