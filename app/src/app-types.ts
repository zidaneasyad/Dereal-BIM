/** How the parts are plugged together. app.ts makes it; the screen receives it. */
import type { CommandApi, DeriveApi, DrawStyle, ElementRecord, HitApi, ModuleHost, ResolvedElement, SessionApi, Store, StoredFile, SyncApi, ToolRunner, ToolSpec, Watchable } from './contracts';
import type { Sections } from './sections';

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
  readonly sections: Sections;
  readonly style: Watchable<DrawStyle>;
  /** Name of the connected Google Drive root folder, or null when none is remembered. */
  readonly driveName: Watchable<string | null>;
  /** Connects the remembered Drive folder (one click) or picks a new one. */
  connectDrive(pickNew?: boolean): Promise<boolean>;
  /** Element settings with the project defaults filled in. */
  resolve(el: ElementRecord): ResolvedElement;
  /** Every project on this computer and Drive folder, newest first, without the automatic copies. */
  projects(): Promise<readonly StoredFile[]>;
  /** Current project file path (e.g. "Untitled.dbim"). */
  readonly path: string;
  /** An automatic copy opens as a new project; the project itself stays as it is. */
  openProject(path: string): Promise<{ readonly ok: true } | { readonly ok: false; readonly say: string }>;
  /** Saves a fresh plan thumbnail of this project in the browser. */
  saveThumb(): Promise<void>;
  /** All cached SVG plan thumbnails kept in the browser, keyed by project path. */
  loadThumbs(): Promise<ReadonlyMap<string, string>>;
  /** True only when nothing has changed since this project was made. */
  isEmpty(): boolean;
  /** Starts a fresh empty project (reloads only if the current project has changes). Returns true when already empty. */
  startEmpty(): Promise<boolean>;
  /** Something I have to know at the start. */
  readonly notice: string;
}
