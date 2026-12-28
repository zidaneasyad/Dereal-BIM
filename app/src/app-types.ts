/** How the parts are plugged together. app.ts makes it; the screen receives it. */
import type { CommandApi, DeriveApi, DrawStyle, ElementRecord, HitApi, ModuleHost, ResolvedElement, SessionApi, Store, StoredFile, SyncApi, ToolRunner, ToolSpec, Watchable } from './contracts';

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
  /** Every project on this computer, newest first, without the automatic copies. */
  projects(): Promise<readonly StoredFile[]>;
  /** An automatic copy opens as a new project; the project itself stays as it is. */
  openProject(path: string): Promise<void>;
  /** Something I have to know at the start. */
  readonly notice: string;
}
