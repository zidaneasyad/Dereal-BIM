/** How the parts are plugged together. app.ts makes it; the screen receives it. */
import type { CommandApi, DeriveApi, DrawStyle, ElementRecord, HitApi, ModuleHost, ResolvedElement, SessionApi, Store, SyncApi, ToolRunner, ToolSpec, ViewState, Watchable } from './contracts';

export interface App {
  readonly store: Store;
  readonly host: ModuleHost;
  readonly derive: DeriveApi;
  readonly commands: CommandApi;
  readonly tools: ToolRunner;
  /** All tools of all modules, plus the shared modify tools. */
  readonly toolSpecs: readonly ToolSpec[];
  readonly session: SessionApi;
  readonly files: SyncApi;
  readonly hit: HitApi;
  readonly style: Watchable<DrawStyle>;
  /** Element settings with the project defaults filled in. */
  resolve(el: ElementRecord): ResolvedElement;
  /** The view of the model for hit(), snap and the panel. */
  fit(what: 'all' | 'selection'): Partial<ViewState>;
}

/**
 * Fixed names, so parts can be written at the same time:
 *   core/num.ts             mm, deg, pt, sum, num
 *   core/geo/band.ts        band: BandApi           core/geo/region.ts   region: RegionApi
 *   core/store.ts           createStore(project: Project): Store
 *   core/units.ts           units: UnitApi
 *   core/joint/solve.ts     joint: JointApi
 *   core/module/find.ts     findModules(): readonly ModuleSpec[]
 *   core/module/host.ts     createHost(specs): ModuleHost
 *   core/resolve.ts         resolve(store, host, el): ResolvedElement
 *   core/derive.ts          createDerive(store, host): DeriveApi
 *   core/command/run.ts     createCommands(store, derive, host, session: () => SessionApi | null): CommandApi
 *   core/tool/runner.ts     createRunner(deps): ToolRunner      core/tool/snap.ts  snap: SnapApi      core/tool/hit.ts  hit: HitApi
 *   library/start.ts        emptyProject(name: string): Project; styles: readonly DrawStyle[]
 *   file/format.ts          format: FormatApi       file/browser.ts  browserStore(): ProjectStore     file/sync.ts  createSync(store, to, path): SyncApi
 *   settings/settings.ts    createSettings(store): SettingsApi
 *   session.ts              createSession(settings, files, open): SessionApi
 *   draw/canvas.ts          createCanvas(app: App): CanvasApi
 *   view3d/index.ts         scene: SceneApi  (only ever loaded with import())
 */
