import { readFile } from 'fs/promises'
import { basename, dirname, isAbsolute, join } from 'path'
import {
  commands,
  Disposable,
  ExtensionContext,
  extensions,
  GlobPattern,
  Uri,
  window,
  workspace,
} from 'vscode'

const debounceWithDoubleTimeIfLastCallNear = function (
  func: (...args: any[]) => void,
  wait: number
) {
  let timeout: NodeJS.Timeout | undefined
  let lastCallTime: number | undefined
  const maxWait = wait * 2

  return function (...args: any[]) {
    const later = () => {
      timeout = undefined
      lastCallTime = Date.now()
      func(...args)
    }

    if (timeout) {
      clearTimeout(timeout)
    }

    const now = Date.now()
    const timeSinceLastCall = lastCallTime ? now - lastCallTime : null

    if (timeSinceLastCall && timeSinceLastCall >= maxWait) {
      timeout = setTimeout(later, wait * 2)
    } else {
      timeout = setTimeout(later, wait)
    }

  }
}

type WatcherKey =
  'Shared' | 'Typescript' | 'ESLint' | 'Oxlint' | 'Oxfmt' | 'TSGo'
type MonitorMode = true | 'auto-detect' | false
type MonitorKey = Extract<keyof ConfigProperties, `monitorFilesFor${string}`>
type NotificationKey =
  Extract<keyof ConfigProperties, `showRestartNotificationFor${string}`>

type ConfigProperties = {
  monitorFilesForTypescript: MonitorMode
  monitorFilesForESLint: MonitorMode
  monitorFilesForOxlint: MonitorMode
  monitorFilesForOxfmt: MonitorMode
  monitorFilesForTSGo: MonitorMode
  fileGlobForShared: GlobPattern[]
  fileGlobForTypescript: GlobPattern[]
  fileGlobForESLint: GlobPattern[]
  fileGlobForOxlint: GlobPattern[]
  fileGlobForOxfmt: GlobPattern[]
  fileGlobForTSGo: GlobPattern[]
  showRestartNotificationForTypescript: boolean
  showRestartNotificationForESLint: boolean
  showRestartNotificationForOxlint: boolean
  showRestartNotificationForOxfmt: boolean
  showRestartNotificationForTSGo: boolean
}

const TS_EXT_ID = 'vscode.typescript-language-features'
const ESLINT_EXT_ID = 'dbaeumer.vscode-eslint'
const OXC_EXT_ID = 'oxc.oxc-vscode'
const TSGO_EXT_ID = 'TypeScriptTeam.native-preview'
const THIS_EXT_NAME = 'vscode-auto-restart-linters'
const THIS_EXT_ID = `chrp.${THIS_EXT_NAME}`
const THIS_EXT_CONFIG_PREFIX = `autoRestart` // i.e. Configuration `section`

const OXLINT_LSP_MIN_VERSION = '1.29.0'
const OXLINT_TSCONFIG_WATCH_MIN_VERSION = '1.33.0'
const OXFMT_LSP_MIN_VERSION = '0.15.0'
const OXFMT_EDITORCONFIG_WATCH_MIN_VERSION = '0.24.0'
const OXFMT_PRETTIERIGNORE_WATCH_MIN_VERSION = '0.72.0'
// Snapshot LSP, microsoft/typescript-go#1505
const TSGO_SNAPSHOT_LSP_DATE = '20250822'

let sharedWatcher: Disposable
let tsWatcher: Disposable
let eslintWatcher: Disposable
let oxlintWatcher: Disposable
let oxfmtWatcher: Disposable
let tsgoWatcher: Disposable

export function activate(context: ExtensionContext) {
  const debouncedRestart = (fn: () => void) =>
    debounceWithDoubleTimeIfLastCallNear(fn, 2000)

  const restartTs = debouncedRestart(makeRestartFn(
    TS_EXT_ID, 'monitorFilesForTypescript',
    'typescript.restartTsServer',
    'showRestartNotificationForTypescript', 'TypeScript',
  ))
  const restartEslint = debouncedRestart(makeRestartFn(
    ESLINT_EXT_ID, 'monitorFilesForESLint',
    'eslint.restart',
    'showRestartNotificationForESLint', 'ESLint',
  ))
  const restartOxlint = debouncedRestart(makeRestartFn(
    OXC_EXT_ID, 'monitorFilesForOxlint',
    'oxc.restartServer',
    'showRestartNotificationForOxlint', 'Oxlint',
  ))
  const restartOxfmt = debouncedRestart(makeRestartFn(
    OXC_EXT_ID, 'monitorFilesForOxfmt',
    'oxc.restartServerFormatter',
    'showRestartNotificationForOxfmt', 'Oxfmt',
  ))
  const restartTSGo = debouncedRestart(makeRestartFn(
    TSGO_EXT_ID, 'monitorFilesForTSGo',
    'typescript.native-preview.restart',
    'showRestartNotificationForTSGo', 'tsgo',
  ))

  // These servers watch their own config files through
  // `workspace/didChangeWatchedFiles` from a given version: restarting them on
  // those files is redundant. The shared watcher still restarts them, to pick
  // up a new binary or a config preset updated in node_modules.
  const restartOxlintUnlessSelfWatched = unlessServerWatches(
    (uri) => isOxcToolSelfWatched('oxlint', uri),
    restartOxlint,
  )
  const restartOxfmtUnlessSelfWatched = unlessServerWatches(
    (uri) => isOxcToolSelfWatched('oxfmt', uri),
    restartOxfmt,
  )
  const restartTSGoUnlessSelfWatched = unlessServerWatches(
    isTSGoSelfWatched,
    restartTSGo,
  )

  function setupWatchers() {
    sharedWatcher?.dispose()
    tsWatcher?.dispose()
    eslintWatcher?.dispose()
    oxlintWatcher?.dispose()
    oxfmtWatcher?.dispose()
    tsgoWatcher?.dispose()

    sharedWatcher = initWatcher('Shared', () => {
      restartTs()
      restartEslint()
      restartOxlint()
      restartOxfmt()
      restartTSGo()
    })

    if (getConfig('monitorFilesForTypescript')) {
      tsWatcher = initWatcher('Typescript', restartTs)
    }
    if (getConfig('monitorFilesForESLint')) {
      eslintWatcher = initWatcher('ESLint', restartEslint)
    }
    if (getConfig('monitorFilesForOxlint')) {
      oxlintWatcher = initWatcher('Oxlint', restartOxlintUnlessSelfWatched)
    }
    if (getConfig('monitorFilesForOxfmt')) {
      oxfmtWatcher = initWatcher('Oxfmt', restartOxfmtUnlessSelfWatched)
    }
    if (getConfig('monitorFilesForTSGo')) {
      tsgoWatcher = initWatcher('TSGo', restartTSGoUnlessSelfWatched)
    }
  }

  workspace.onDidChangeConfiguration((e) => {
    // Re-initiate the watchers might be overkill when any configuration
    // changed, but it's the easiest way to make sure the watchers are
    // up-to-date with the latest configuration.
    if (e.affectsConfiguration(THIS_EXT_CONFIG_PREFIX)) {
      setupWatchers()
    }
  })

  setupWatchers()
}

export function deactivate() {
  sharedWatcher?.dispose()
  tsWatcher?.dispose()
  eslintWatcher?.dispose()
  oxlintWatcher?.dispose()
  oxfmtWatcher?.dispose()
  tsgoWatcher?.dispose()
  console.log(`Extension ${THIS_EXT_ID} is now deactivated!`)
}

// ===== Utils =====

function getConfig<K extends keyof ConfigProperties>(
  property: K): ConfigProperties[K] {
  return workspace.getConfiguration(THIS_EXT_CONFIG_PREFIX).get(property)!
}

function makeRestartFn(
  extId: string,
  monitorKey: MonitorKey,
  command: string,
  notificationKey: NotificationKey,
  label: string,
) {
  return function () {
    const mode = getConfig(monitorKey)
    if (!mode) { return }
    const ext = extensions.getExtension(extId)
    if (!ext || !ext.isActive) {
      if (mode === true) {
        window.showWarningMessage(
          `${label} extension is not installed or not active.`
        )
      }
      return
    }
    return commands.executeCommand(command).then(() => {
      if (getConfig(notificationKey)) {
        window.showInformationMessage(`${label} Server Restarted`)
      }
    })
  }
}

// ===== Server self-watching =====

interface PackageJson {
  name?: string
  version?: string
}

function unlessServerWatches(
  isSelfWatched: (uri: Uri) => Promise<boolean>,
  restart: () => void,
) {
  return async function (uri: Uri) {
    if (!(await isSelfWatched(uri))) {
      restart()
    }
  }
}

async function isOxcToolSelfWatched(tool: 'oxlint' | 'oxfmt', uri: Uri) {
  const minVersion = tool === 'oxlint'
    ? getOxlintSelfWatchMinVersion(uri)
    : getOxfmtSelfWatchMinVersion(uri)
  if (!minVersion) { return false }
  const version = await getOxcToolVersion(tool, uri)
  return version !== undefined && isVersionAtLeast(version, minVersion)
}

function getOxlintSelfWatchMinVersion(uri: Uri) {
  if (basename(uri.fsPath).startsWith('tsconfig')) {
    // The server watches tsconfig only for type-aware linting. Otherwise it
    // reads tsconfig only through `oxc.tsConfigPath`, without watching it.
    if (workspace.getConfiguration('oxc', uri).get<string>('tsConfigPath')) {
      return undefined
    }
    return OXLINT_TSCONFIG_WATCH_MIN_VERSION
  }
  return OXLINT_LSP_MIN_VERSION
}

function getOxfmtSelfWatchMinVersion(uri: Uri) {
  switch (basename(uri.fsPath)) {
  case '.prettierignore': return OXFMT_PRETTIERIGNORE_WATCH_MIN_VERSION
  case '.editorconfig': return OXFMT_EDITORCONFIG_WATCH_MIN_VERSION
  default: return OXFMT_LSP_MIN_VERSION
  }
}

async function getOxcToolVersion(tool: 'oxlint' | 'oxfmt', uri: Uri) {
  // A custom binary path hides the version.
  if (workspace.getConfiguration('oxc', uri).get<string>(`path.${tool}`)) {
    return undefined
  }
  const folder = workspace.getWorkspaceFolder(uri)
  if (!folder) { return undefined }
  return findPackageVersion(tool, folder.uri.fsPath)
}

// Same lookup order as the TypeScript Native Preview extension. A tsdk can
// point to tsgo, to tsrs (oxc's Rust port of TypeScript 7), or, for the
// native-only sources, to a JS TypeScript the extension then ignores.
const TSDK_SOURCES = [
  { section: 'js/ts', key: 'tsdk.path' },
  { section: 'typescript', key: 'tsdk' },
  { section: 'typescript.native-preview', key: 'tsdk' },
]

async function isTSGoSelfWatched(uri: Uri) {
  const folder = workspace.getWorkspaceFolder(uri)
  for (const { section, key } of TSDK_SOURCES) {
    const tsdkPath = workspace.getConfiguration(section, uri).get<string>(key)
    if (!tsdkPath) { continue }
    const tsdkDir = isAbsolute(tsdkPath) || !folder
      ? tsdkPath
      : join(folder.uri.fsPath, tsdkPath)
    const packageJson = await findNamedPackageJson(tsdkDir)
    if (!packageJson) { return false }
    const selfWatched = isTsdkPackageSelfWatched(packageJson)
    if (selfWatched !== undefined) { return selfWatched }
  }
  const bundledVersion: string | undefined =
    extensions.getExtension(TSGO_EXT_ID)?.packageJSON.version
  return bundledVersion !== undefined
    && isVersionAtLeast(bundledVersion, `0.${TSGO_SNAPSHOT_LSP_DATE}.0`)
}

// Returns `undefined` for a package that is not a native TypeScript.
function isTsdkPackageSelfWatched(
  { name = '', version = '' }: PackageJson
): boolean | undefined {
  if (name === 'tsrs' || name.startsWith('@tsrs/')) { return true }
  const isNative = name.startsWith('@typescript/native-preview')
    || (name === 'typescript' && isVersionAtLeast(version, '7.0.0'))
  if (!isNative) {
    return name === 'typescript' ? undefined : false
  }
  const devDate = /-dev\.(\d{8})/.exec(version)?.[1]
  return devDate === undefined || devDate >= TSGO_SNAPSHOT_LSP_DATE
}

async function readPackageJson(
  dir: string
): Promise<PackageJson | undefined> {
  try {
    return JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
  } catch {
    return undefined
  }
}

async function findNamedPackageJson(
  fromDir: string
): Promise<PackageJson | undefined> {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const packageJson = await readPackageJson(dir)
    if (packageJson?.name) { return packageJson }
    if (dirname(dir) === dir) { return undefined }
  }
}

async function findPackageVersion(
  packageName: string,
  fromDir: string,
): Promise<string | undefined> {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const packageJson =
      await readPackageJson(join(dir, 'node_modules', packageName))
    if (packageJson) { return packageJson.version }
    if (dirname(dir) === dir) { return undefined }
  }
}

function isVersionAtLeast(version: string, minVersion: string) {
  const parts = version.split('.').map((part) => parseInt(part, 10) || 0)
  const minParts = minVersion.split('.').map((part) => parseInt(part, 10))
  for (let i = 0; i < minParts.length; i++) {
    const part = parts[i] ?? 0
    if (part !== minParts[i]) { return part > minParts[i] }
  }
  return true
}

function initWatcher(
  watcherName: WatcherKey,
  cb: (uri: Uri) => Thenable<unknown> | void
): Disposable {
  const globs = getConfig(`fileGlobFor${watcherName}`)

  function createEventHandler(type: string) {
    return async (e: Uri) => {
      const filePath = e.path || e.fsPath
      try {
        await cb(e)
      } catch (err) {
        throw new Error(
          `Failed to restart server when the file "${filePath}" was ${type}`,
          { cause: err }
        )
      }
    }
  }

  const watchers = globs.map(glob => {
    const watcher = workspace.createFileSystemWatcher(glob, false, false, false)
    watcher.onDidCreate(createEventHandler('created'))
    watcher.onDidChange(createEventHandler('changed'))
    watcher.onDidDelete(createEventHandler('deleted'))
    return watcher
  })

  return Disposable.from(...watchers)
}
