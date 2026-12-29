/** How the parts are plugged together. app.ts makes it; the screen receives it. */
import type { CommandApi, DeriveApi, DrawStyle, ElementRecord, HitApi, ModuleHost, ResolvedElement, SessionApi, Store, StoredFile, SyncApi, ToolRunner, ToolSpec, Watchable } from './contracts';
import type { Sections } from './sections';

export type AiLinkState =
  | { readonly at: 'off' | 'connecting' | 'on' }
  | { readonly at: 'pair'; readonly error?: string }
  | { readonly at: 'error'; readonly say: string };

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
  /** State of the local AI helper link. */
  readonly aiState: Watchable<AiLinkState>;
  /** Connects to the local AI helper (optional 12-character pairing code). */
  connectAi(code?: string): Promise<void>;
  /** Ends the local AI helper link. */
  disconnectAi(): void;
  /** Element settings with the project defaults filled in. */
  resolve(el: ElementRecord): ResolvedElement;
  /** Every project on this computer and Drive folder, newest first, without the automatic copies. */
  projects(): Promise<readonly StoredFile[]>;
  /** An automatic copy opens as a new project; the project itself stays as it is. */
  openProject(path: string): Promise<void>;
  /** Something I have to know at the start. */
  readonly notice: string;
}
