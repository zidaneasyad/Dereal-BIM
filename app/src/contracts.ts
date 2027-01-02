/**
 * contracts.ts: the types and function signatures shared between the parts, for Step 1.
 * Read together with architecture.md. Types only: nothing here is implemented.
 *
 * Fixed conventions
 *  - Lengths are millimetres, angles are degrees. x to the right, y up, z up. Positive angles turn left.
 *  - "Left" and "right" of a path are as seen walking from its start to its end.
 *  - Across a path, t is the distance from the path: positive on the left, negative on the right.
 *  - Along a path, s is the distance from its start.
 *  - The core never names an element. Only a module knows what it is.
 */

// ───────────────────────────────────────────────────────────── 1. Numbers and geometry

/** Millimetres. Rounded to 0.1 when an edit is committed; full precision while calculating. */
export type Mm = number;
/** Degrees. Rounded to 0.0001 when an edit is committed. */
export type Deg = number;
export type Pt = readonly [x: Mm, y: Mm];
export type Vec = readonly [x: number, y: number];
export type Box = readonly [x0: Mm, y0: Mm, x1: Mm, y1: Mm];
export type ZRange = readonly [bottom: Mm, top: Mm];

/** A straight or circular piece. turn = how far the direction turns from a to b; 0 = straight, 90 = quarter circle to the left. */
export interface Piece {
  readonly a: Pt;
  readonly b: Pt;
  readonly turn: Deg;
}

/** A closed outline. Material is on the left while walking along it, so holes run clockwise. */
export type Loop = readonly Piece[];
/** One region: the first loop is the outside, the rest are holes. */
export type Region = readonly Loop[];

/** core/num.ts: the only place where rounding happens. */
export interface NumApi {
  /** Math.round(v * 10) / 10, never -0. Equal inputs always give the identical number. */
  mm(v: number): Mm;
  /** Math.round(v * 10000) / 10000, in (-360, 360), never -0. */
  deg(v: number): Deg;
  pt(p: Pt): Pt;
  /** Reads "3000/2", "1200+150", "3000". Null when it isn't a sum. */
  sum(text: string): number | null;
}

/** core/geo/band.ts: moving between plan points and (s, t) beside a piece. Beyond its ends an arc continues as a straight tangent. */
export interface BandApi {
  length(p: Piece): Mm;
  at(p: Piece, s: Mm, t: Mm): Pt;
  st(p: Piece, q: Pt): readonly [s: Mm, t: Mm];
  directionAt(p: Piece, s: Mm): Vec;
  /** The parallel piece at distance t. Null if an arc would collapse (radius under 0.5). */
  parallel(p: Piece, t: Mm): Piece | null;
  /** Crossings of two pieces. extend also counts their straight extensions. */
  meet(p: Piece, q: Piece, extend: boolean): readonly Pt[];
  /** Radius of an arc, or null when straight. */
  radius(p: Piece): Mm | null;
  /** The turn that gives this radius on this chord, keeping the bulge side. Null if the radius is under half the chord. */
  turnForRadius(a: Pt, b: Pt, radius: Mm, side: Side): Deg | null;
  turnThrough(a: Pt, b: Pt, onCurve: Pt): Deg;
  reverse(p: Piece): Piece;
}

export interface RegionApi {
  area(r: Region): number;
  contains(r: Region, p: Pt): boolean;
  box(r: Region): Box;
}

export type Side = 'left' | 'right';
export type EndName = 'start' | 'end';

// ───────────────────────────────────────────────────────────── 2. Records: what is saved

/** Unique in a project, never reused, never changed. A short prefix and a counter: "w12". */
export type Id = string;
/** The module that owns the element, for example the folder name under modules/. */
export type Kind = string;

export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
export type Settings = { readonly [key: string]: Json };

/** The four base shapes. An element record carries exactly one. */
export type Shape = PathShape | AreaShape | PointShape | HoleShape;

export interface PathShape {
  readonly base: 'path';
  /** Two points or more. */
  readonly pts: readonly Pt[];
  /** One turn per segment; left out when all are straight. */
  readonly turns?: readonly Deg[];
  /** One height per point, above the story; left out when level. For slopes, gutters, pipes and braces. Split and add-corner work out the height in between. */
  readonly heights?: readonly Mm[];
  readonly on?: OnFace;
}
/**
 * Where a shape lies. Left out: flat in the plan.
 * Given: on this upright face of another element. Then x runs along the face from its start and y is the height above the story.
 * For cladding, painted areas, tiles and sockets. The shape moves with the face. Until elevations exist (Step 4) only commands can place it.
 */
export type OnFace = PartRef;
export interface Ring {
  readonly pts: readonly Pt[];
  readonly turns?: readonly Deg[];
}
export interface AreaShape {
  readonly base: 'area';
  readonly outline: Ring;
  readonly holes?: readonly Ring[];
  readonly on?: OnFace;
}
export interface PointShape {
  readonly base: 'point';
  readonly at: Pt;
  /** The other end of something slanted, in plan. Left out, it stands upright. */
  readonly head?: Pt;
  readonly angle?: Deg;
  readonly on?: OnFace;
}
export interface HoleShape {
  readonly base: 'hole';
  readonly host: Id;
  /** A second host it sits in as well, such as the wall round the corner. It goes when either of them goes. */
  readonly also?: Id;
  /** In a path host: which end holds it and the distance from there to the near edge. */
  readonly hold?: 'nearer' | 'start' | 'end' | 'middle';
  readonly dist?: Mm;
  /** In an area host: its own outline. */
  readonly outline?: Ring;
}

/** One element, one line in the file. Frozen: an edit replaces the record, never changes it. */
export interface ElementRecord {
  readonly k: Kind;
  readonly id: Id;
  readonly shape: Shape;
  /** Home story. */
  readonly story: Id;
  /** Left out when it is the module's default layer. */
  readonly layer?: Id;
  /** Main library item: a composite, a profile or a block. */
  readonly type?: Id;
  /** The visible Element ID, "W-001". Can be edited; never used as a reference. */
  readonly label?: string;
  readonly note?: string;
  /** The group it is directly in. */
  readonly group?: Id;
  /** Named references to other elements, such as { host: "b3" }. */
  readonly links?: { readonly [name: string]: PartRef };
  /** Changes on single edges, by part name, such as { "top": { slope: [3500, 2800] } }. */
  readonly edges?: { readonly [part: PartName]: EdgeChange };
  /** The module's own settings. Only values that differ from the project defaults. */
  readonly set?: Settings;
}

/** A change in height on one edge. Removing it brings the normal element back. */
export type EdgeChange =
  | { readonly slope: readonly [atStart: Mm, atEnd: Mm] }
  /** From distance s along the edge, the height is z. */
  | { readonly steps: readonly { readonly s: Mm; readonly z: Mm }[] }
  /** Follows whatever this element offers from below, from Step 4. */
  | { readonly follow: Id };

/** Everything else that is saved: one record per library item, layer, story and so on. */
export type OtherRecord =
  | MaterialRecord | CompositeRecord | LayerRecord | LayerComboRecord
  | StoryRecord | FavoriteRecord | DefaultsRecord | GuideRecord | SceneRecord
  | HatchRecord | DataRecord | ViewRecord | SheetRecord | MasterRecord | PublisherRecord | GroupRecord;

export type AnyRecord = ElementRecord | OtherRecord;

export interface MaterialRecord {
  readonly k: 'material';
  readonly id: Id;
  readonly name: string;
  /** The higher one runs through at a joint. */
  readonly priority: number;
  readonly hatch: HatchId;
  /** Surface colour, "#rrggbb". */
  readonly colour: string;
  /** What its faces show in 3D documents, in real size, such as boards or tiles. Left out = nothing. */
  readonly surface?: HatchId;
  /** Optional real-mm size of one surface unit: [size] or [width, height]. Left out = pattern default. */
  readonly surfaceSize?: readonly [Mm] | readonly [Mm, Mm];
  /** Optional direction of surface pattern: 'level' (default) or 'along' the longest side. */
  readonly surfaceDir?: 'level' | 'along';
  /** Picture of the surface, for 3D. Missing file = the colour is used. */
  readonly picture?: AssetRef;
  readonly product?: ProductInfo;
  readonly credit?: Credit;
}
/** Added: where something imported comes from. */
export interface Credit { readonly source?: string; readonly author?: string; readonly licence?: string }
/**
 * Added: a body read from a file, kept once per project as the set of a DataRecord and named by every element that shows it.
 * In mm: across from 0 (left when you look at it from behind), from its back (0) to its front, up from 0.
 */
export interface ModelData {
  /** Of its content, so the same thing isn't taken in twice. */
  readonly hash: string;
  readonly size: readonly [across: Mm, deep: Mm, high: Mm];
  /** Packed by core/body.ts: points in tenths of a mm, faces as triangles. sheet: not closed, so it is seen from both sides. */
  readonly bodies: readonly { readonly mat: Id; readonly at: string; readonly faces: string; readonly sheet?: true }[];
  /** In plan: what is white, its outline, and the lines within. Each a row of x, y, x, y. */
  readonly white: readonly (readonly Mm[])[];
  readonly outline: readonly (readonly Mm[])[];
  readonly lines: readonly (readonly Mm[])[];
  readonly credit?: Credit;
}
/** A file in "BIM Studio/library/assets/", named by its content, so the same picture is stored once. The project only holds this reference. */
export interface AssetRef {
  readonly hash: string;
  readonly name: string;
  /** Real size of one picture, for correct tiling. */
  readonly size?: readonly [width: Mm, height: Mm];
}
/** What is known about a real product. Fits a material, a block or an element type. Every price carries its source and date. */
export interface ProductInfo {
  readonly brand?: string;
  readonly code?: string;
  readonly link?: string;
  /** Size of one piece, for laying patterns and waste. */
  readonly module?: readonly Mm[];
  readonly price?: { readonly amount: number; readonly currency: string; readonly per: string; readonly source: string; readonly date: string };
  readonly more?: Settings;
}
/** A hatch of my own, for example one tile pattern. */
export interface HatchRecord {
  readonly k: 'hatch';
  readonly id: Id;
  readonly name: string;
  /** 'real': mm in the building, such as 600 x 600 tiles. 'paper': mm on the sheet, such as a material symbol. */
  readonly size: 'real' | 'paper';
  readonly lines: readonly { readonly angle: Deg; readonly from: Pt; readonly spacing: Mm; readonly shift?: Mm; readonly dash?: readonly Mm[] }[];
  readonly credit?: Credit;
}
/**
 * A saved view in the View Map. It always names its layer combination and drawing style, so a view is never "custom".
 * Opening it sets all of this at once. A sheet shows it live: change the drawing and every sheet follows.
 */
export type View3dLook = 'lines' | 'white' | 'colour' | 'shaded';
/** One plane. off: it stays, but takes nothing away. turned: opened from its other side. */
export type CutPlane = { readonly off?: true; readonly turned?: true } & (
  | { readonly kind: 'story'; readonly story: Id }
  | { readonly kind: 'section'; readonly section: Id }
  | { readonly kind: 'z'; readonly z: Mm }
  /** Upright, through a plan point. around: the compass direction it is opened from; what lies on that side is taken away. */
  | { readonly kind: 'free'; readonly at: Pt; readonly around: Deg });
/** many: what lies behind all of its planes stays. off: none of them cuts, and they are kept. */
export type View3dCut = { readonly kind: 'off' } | CutPlane | { readonly kind: 'many'; readonly cuts: readonly CutPlane[]; readonly off?: true };
/** What is further away gets thinner and lighter. */
export type Fade = 'off' | 'soft' | 'strong';
export interface ViewRecord {
  readonly k: 'view';
  readonly id: Id;
  readonly name: string;
  /** Place in the View Map. */
  readonly order: number;
  readonly folder?: string;
  readonly view: ViewName;
  readonly story: Id;
  readonly combo: Id;
  readonly style: Id;
  /** Paper scale: 100 means 1:100. */
  readonly scale: number;
  readonly centre: Pt;
  /** Height of the 3D/isometric turning point. Left out = 1200 mm. */
  readonly centreZ?: Mm;
  readonly mmPerPixel: number;
  /** Camera of a 3D or isometric view. */
  readonly orbit?: Orbit;
  /** Plan only: the part that is shown. Left out = everything. */
  readonly crop?: Box;
  /** Which section or elevation, for view 'section'. */
  readonly section?: Id;
  readonly stories3d?: 'all' | 'up-to';
  readonly showAbove?: boolean;
  /** Room labels visible in this view. Left out = true. */
  readonly roomLabels?: boolean;
  /** Moved section/view room label positions by element id. */
  readonly labelAt?: { readonly [id: Id]: Pt };
  /** 3D/isometric drawing look on paper. Left out = 'shaded'. */
  readonly look3d?: View3dLook;
  /** Material hatch patterns on 3D/isometric faces. Left out = false. */
  readonly pattern3d?: boolean;
  /** 3D/isometric cut face fill. Left out = 'hatch'. */
  readonly cutFill3d?: 'hatch' | 'solid';
  /** 3D/isometric cut plane. Left out = off. */
  readonly cut3d?: View3dCut;
  /** Left out = off. */
  readonly fade?: Fade;
  /** Datum/grid lines visible in this view. Default: true in plan/section, false in 3D/iso. */
  readonly showGrid?: boolean;
}
export interface SheetRecord {
  readonly k: 'sheet';
  readonly id: Id;
  readonly number: string;
  readonly name: string;
  readonly order: number;
  readonly paper: 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
  readonly portrait?: true;
  readonly master?: Id;
  readonly placed: readonly PlacedView[];
  /** Title block fields that differ from the project's own, such as { "drawnBy": "..." }. */
  readonly title?: Settings;
}
export type MasterAnchor = 'left' | 'right' | 'center' | number;
export type MasterAnchorY = 'bottom' | 'top' | 'middle' | number;
export interface MasterMargins {
  readonly left: Mm;
  readonly right: Mm;
  readonly top: Mm;
  readonly bottom: Mm;
}
export interface MasterLogo {
  readonly key: string;
  readonly at: Pt;
  readonly size: readonly [Mm, Mm];
  readonly anchor?: readonly [MasterAnchor, MasterAnchorY];
  readonly data: string;
  readonly px: readonly [number, number];
  readonly name?: string;
}
export interface MasterNumbering {
  readonly prefix: string;
  readonly start: number;
  readonly step: number;
  readonly pad?: number;
}
/** A master layout: frame, margins, drawing area, logos, numbering. Drawn elements live as regular line/fill/text records with story = master.id. */
export interface MasterRecord {
  readonly k: 'master';
  readonly id: Id;
  readonly name: string;
  readonly order: number;
  readonly paper: SheetRecord['paper'] | 'custom';
  readonly portrait?: true;
  readonly size?: readonly [Mm, Mm];
  readonly margins: MasterMargins;
  readonly area: readonly [Mm, Mm, Mm, Mm];
  readonly logos?: readonly MasterLogo[];
  readonly numbering?: MasterNumbering;
}
/** A saved view on a sheet. Millimetres on paper, from the lower left corner of the sheet. */
export interface PlacedView {
  readonly key: string;
  readonly view: Id;
  readonly at: Pt;
  readonly size: readonly [width: Mm, height: Mm];
  /** Left out = the view's own scale. */
  readonly scale?: number;
  /** Plan point in the middle of the frame. Left out = the middle of the drawing. */
  readonly centre?: Pt;
  /** Height of the 3D/isometric turning point in the frame. Left out = the view's own or 1200 mm. */
  readonly centreZ?: Mm;
  readonly caption?: string;
  /** True while placed automatically and not yet moved or resized by hand. */
  readonly auto?: true;
  /** When set, this frame renders a schedule table instead of a model view. */
  readonly study?: string;
}
/** Which sheets are published together, and how. */
export interface PublisherRecord {
  readonly k: 'publisher';
  readonly id: Id;
  readonly name: string;
  readonly sheets: 'all' | readonly Id[];
  readonly files: 'one' | 'each';
  /** May hold {project}, {number}, {name} and {date}. */
  readonly fileName: string;
  readonly colour: 'style' | 'grey';
}
/** Project data that belongs to one module or study: circuits, price lists, rebar rules, location, publisher sets. The core only stores it. */
export interface DataRecord {
  readonly k: 'data';
  readonly id: Id;
  /** The module or study that owns it. */
  readonly for: string;
  readonly name?: string;
  readonly set: Settings;
}
export interface CompositeRecord {
  readonly k: 'composite';
  readonly id: Id;
  readonly name: string;
  /** Kinds that may use it. */
  readonly for: readonly Kind[];
  /** From the outside (or top) to the inside (or bottom). */
  readonly skins: readonly Skin[];
}
export interface Skin {
  readonly mat: Id;
  /** 1 mm or more. */
  readonly t: Mm;
  readonly role: 'core' | 'finish' | 'other';
}
export interface LayerRecord {
  readonly k: 'layer';
  readonly id: Id;
  readonly name: string;
  readonly hidden?: true;
  readonly locked?: true;
}
export interface LayerComboRecord {
  readonly k: 'combo';
  readonly id: Id;
  readonly name: string;
  /** Layers that are hidden or locked; every other layer is visible and open. */
  readonly hidden: readonly Id[];
  readonly locked: readonly Id[];
}
export type StoryType = 'foundation' | 'floor' | 'mezzanine' | 'roof';
export interface StoryRecord {
  readonly k: 'story';
  readonly id: Id;
  readonly name: string;
  readonly level: Mm;
  readonly height: Mm;
  readonly type?: StoryType;
  readonly cut?: Mm;
  readonly trace?: Id | 'below' | 'above' | 'off';
  readonly combo?: Id;
}
export interface FavoriteRecord {
  readonly k: 'favorite';
  readonly id: Id;
  readonly name: string;
  readonly for: Kind;
  readonly type?: Id;
  readonly layer?: Id;
  readonly set?: Settings;
}
/** Default settings of one module, copied into the project the first time that module is used. Later app updates can't alter old drawings. */
export interface DefaultsRecord {
  readonly k: 'defaults';
  readonly id: Id;
  readonly for: Kind;
  readonly type?: Id;
  readonly set: Settings;
}
export interface GuideRecord {
  readonly k: 'guide';
  readonly id: Id;
  readonly at: Pt;
  readonly angle: Deg;
}

/** Elements that act as one thing. The members name the group; a group in another group does the same. Always two members or more. */
export interface GroupRecord {
  readonly k: 'group';
  readonly id: Id;
  readonly group?: Id;
}

/** Project settings for 3D. One record, id "scene"; only values that differ from the defaults. */
export interface SceneRecord {
  readonly k: 'scene';
  readonly id: Id;
  readonly set: Settings;
}

/** A place on an element, by name: { el: "w12", part: "face.out" }. In the file: "w12:face.out". */
export interface PartRef {
  readonly el: Id;
  /** A name from the element's own list of parts. Left out = the whole element. */
  readonly part?: PartName;
}
/** Permanent names, for example "end.start", "ref", "face.out", "core.in". Listed by describe(). */
export type PartName = string;

/** A built-in hatch, or the id of a HatchRecord, which starts with "h-". */
export type HatchId = 'none' | 'solid' | 'diagonal' | 'cross' | 'concrete' | 'brick' | 'studs' | 'dots' | 'stone' | 'gravel' | 'earth' | 'wood' | 'plywood' | 'soft' | 'rigid' | 'steel' | 'glass' | 'reinforced' | 'lightblock' | 'pebbles' | 'fill' | 'screed' | 'clay' | 'endgrain' | 'water' | 'waterproof' | 'grass'
  /** Surfaces, in millimetres in the building. */
  | 'f-brick' | 'f-block' | 'f-tile' | 'f-tile-small' | 'f-subway' | 'f-plank' | 'f-herringbone' | 'f-paving' | 'f-parquet' | 'f-hexagon' | 'f-roof' | 'f-corrugated' | 'f-slats' | 'f-mesh' | 'f-panel'
  | 'grey-25' | 'grey-50' | 'grey-75' | `h-${string}`;

// ───────────────────────────────────────────────────────────── 3. Project file

/** The first line of the file. */
export interface FileHeader {
  /** File format version. */
  readonly denah: number;
  readonly name: string;
  /** Next number for a new id. */
  readonly next: number;
  /** Settings version of each module used in this file. */
  readonly modules: { readonly [kind: string]: number };
}

export interface Project {
  readonly header: FileHeader;
  readonly records: ReadonlyMap<Id, AnyRecord>;
  /** Lines this app couldn't read. Written back exactly as they came, in the same order after everything else. */
  readonly keptLines: readonly string[];
}

export type OpenResult =
  | { readonly ok: true; readonly project: Project; readonly notes: readonly Issue[]; readonly readOnly: boolean }
  | { readonly ok: false; readonly reason: string };

/** file/format.ts */
export interface FormatApi {
  /** Same project in, same text out: records in order of id, keys in a fixed order. */
  write(p: Project): string;
  read(text: string, modules: ModuleSet): OpenResult;
  zip(text: string): Promise<Uint8Array>;
  unzip(bytes: Uint8Array): Promise<string>;
}

/** A migration changes the raw line objects from version n to n + 1. */
export interface FormatMigration {
  readonly from: number;
  run(line: Settings): Settings;
}

/** One interface for the browser, the Drive folder and later the signed-in Drive. */
export interface ProjectStore {
  readonly name: 'browser' | 'folder' | 'drive-api' | 'memory';
  list(): Promise<readonly StoredFile[]>;
  read(path: string): Promise<{ readonly bytes: Uint8Array; readonly stamp: Stamp }>;
  /** Refuses with "changed" when the file no longer matches expected. expected null = the file must not exist yet. */
  write(path: string, bytes: Uint8Array, expected: Stamp | null): Promise<WriteResult>;
  /** Only for renaming a project: its bytes are already safe under the new name. */
  drop(path: string): Promise<void>;
  /** Asks for permission if needed. Call it only from a click. */
  connect(): Promise<boolean>;
  readonly state: 'ready' | 'needs-permission' | 'unavailable';
}
export interface StoredFile {
  readonly path: string;
  readonly stamp: Stamp;
}
export interface Stamp {
  readonly modified: number;
  readonly size: number;
  /** SHA-256 of the bytes. Decides; date and size are only a quick first look. */
  readonly hash?: string;
}
export type WriteResult =
  | { readonly ok: true; readonly stamp: Stamp }
  | { readonly ok: false; readonly why: 'changed'; readonly now: Stamp }
  | { readonly ok: false; readonly why: 'denied' | 'missing-folder' | 'failed'; readonly detail: string };

export type SaveState =
  | { readonly at: 'saved' }
  | { readonly at: 'waiting' | 'saving' }
  | { readonly at: 'browser-only'; readonly why: string; readonly needsPermission?: true; readonly failed?: true }
  | { readonly at: 'two-versions'; readonly mine: Stamp; readonly theirs: Stamp; readonly copyPath: string; readonly error?: string };

/** file/sync.ts */
export interface SyncApi {
  readonly state: Watchable<SaveState>;
  /** Called after every commit. Browser storage at once; the folder 4 s after the last edit. */
  changed(): void;
  saveNow(): Promise<SaveState>;
  /** After "two-versions": continue with one. The other stays as a backup file. */
  choose(which: 'mine' | 'theirs'): Promise<void>;
  backups(): Promise<readonly StoredFile[]>;
}

export interface Watchable<T> {
  readonly value: T;
  subscribe(fn: (v: T) => void): () => void;
}

// ───────────────────────────────────────────────────────────── 4. Store, edits and undo

export interface Store {
  /** Goes up by one at every commit, undo and redo. */
  readonly rev: number;
  readonly project: Project;
  get(id: Id): AnyRecord | undefined;
  element(id: Id): ElementRecord | undefined;
  /** Opens a transaction. Nothing is visible outside it until commit. */
  begin(title: string, by: Author): Tx;
  commit(tx: Tx): Commit;
  undo(): Commit | null;
  redo(): Commit | null;
  /** A temporary copy that shares all unchanged records. Used for previews and dry runs. */
  draft(): Store;
  onCommit(fn: (c: Commit) => void): () => void;
}

export type Author = 'user' | 'ai';

/** What a command writes through. There is no other way to change the project. */
export interface Tx {
  get(id: Id): AnyRecord | undefined;
  element(id: Id): ElementRecord | undefined;
  newId(prefix: string): Id;
  add(r: AnyRecord): void;
  /** Merges. A key that isn't given stays as it is; a key set to null returns to the default. */
  patchSettings(id: Id, set: Settings): void;
  /** Replaces only the given fields of the record. */
  patch(id: Id, fields: Partial<Omit<ElementRecord, 'k' | 'id' | 'set' | 'shape'>>): void;
  /** Replaces only the given fields of the shape: a new outline keeps the holes. */
  patchShape(id: Id, fields: ShapePatch): void;
  put(r: OtherRecord): void;
  remove(id: Id): void;
  /** Tells the core that parts have moved to another element, for example after a split. Every reference follows. */
  remap(map: readonly PartMove[]): void;
  /** Marks changes made only to follow the named edit; listed apart in the result. */
  following(fn: () => void): void;
}
export type ShapePatch =
  | Partial<Omit<PathShape, 'base'>> | Partial<Omit<AreaShape, 'base'>>
  | Partial<Omit<PointShape, 'base'>> | Partial<Omit<HoleShape, 'base'>>;
export interface PartMove {
  readonly from: PartRef;
  readonly to: PartRef;
}

export interface Commit {
  readonly rev: number;
  readonly title: string;
  readonly by: Author;
  /** Old and new record per id; undefined = didn't exist. This is the whole undo step. */
  readonly changes: ReadonlyMap<Id, { readonly before?: AnyRecord; readonly after?: AnyRecord }>;
}

// ───────────────────────────────────────────────────────────── 5. Abilities: how modules work together

/**
 * What an element can offer to others. A module asks for an ability, never for a kind.
 * Each ability has one file in abilities/. A new ability is a new file that adds its line here:
 *   declare module '../contracts' { interface AbilityMap { cover: Cover } }
 */
export interface AbilityMap {
  /** Ready after place(). */
  axis: Axis;
  hosting: Hosting;
  footprint: Footprint;
  /** An area with its own cut height in plan. The only ability the core itself asks for. No element offers it in Step 1. */
  planCut: Cut;
  /** Ready after build(). */
  faces: readonly Face[];
  volume: readonly Solid[];
}
export type AbilityName = keyof AbilityMap;

/** Has a line running through it. */
export interface Axis {
  readonly pieces: readonly Piece[];
  /** One height per point: always one more than there are pieces. */
  readonly z: readonly Mm[];
}
/** Can carry holes. */
export interface Hosting {
  /** One piece for a wall, several for a fence. s runs on from piece to piece. */
  readonly axis: readonly Piece[];
  /** Lowest and highest t of the element. */
  readonly across: readonly [t0: Mm, t1: Mm];
  readonly z: ZRange;
  /** Clear panels of a grid: what is placed in one takes its size. */
  readonly cells?: readonly { readonly s: readonly [from: Mm, to: Mm]; readonly z: ZRange }[];
}
/** Stands on something: its outline at the bottom. */
export interface Footprint {
  readonly region: Region;
  readonly z: Mm;
}
/** Has upright faces that something can measure to or attach to. */
export interface Face {
  readonly part: PartName;
  readonly line: Piece;
  readonly z: ZRange;
  /** The side of the line where the open air is. */
  readonly open: Side;
  /** Where a hole interrupts the face, so a plinth or cladding stops at a door. */
  readonly gaps?: readonly { readonly s: readonly [from: Mm, to: Mm]; readonly z: ZRange }[];
}
/**
 * Has a volume. Each kind of solid has one file in view3d/solids/, found automatically, so a new kind is a new file:
 *   declare module '../contracts' { interface SolidMap { rod: Rod } }
 */
export interface SolidMap {
  prism: Prism;
  mesh: Mesh;
}
export type Solid = { readonly [K in keyof SolidMap]: { readonly solid: K; /** Added. */ readonly paint?: Paint } & SolidMap[K] }[keyof SolidMap];
/** Added: other materials for the look of its faces only. lines: what has an outside and an inside; left and right are seen along them, edge is the rest. Core works it out. */
export interface Paint { readonly top?: Id; readonly edge?: Id; readonly bottom?: Id; readonly lines?: readonly Piece[]; readonly left?: Id; readonly right?: Id }

/** An outline pulled up between two heights. A slope replaces the flat top or bottom: roofs, trimmed walls and stairs are sets of these. */
export interface Prism {
  readonly region: Region;
  readonly z: ZRange;
  readonly top?: SlopePlane;
  readonly bottom?: SlopePlane;
  readonly mat: Id;
  /** Sides of its outline, by number, where a bent surface goes on in the next piece: a line only where it turns out of sight. */
  readonly seams?: readonly number[];
  /** The slope of a bent surface at each corner of the outline, so the light runs on smoothly over the pieces. */
  readonly bend?: readonly Vec[];
}
/** A body of any form, as flat faces between points: a trunk that bends, or all leaves of a tree in one. */
export interface Mesh {
  readonly mat: Id;
  /** x, y, z of each point, one after the other. */
  readonly at: readonly Mm[];
  /** Points by number, left round seen from outside. */
  readonly faces: readonly (readonly number[])[];
  /** Round: a side shows only where it turns out of sight. */
  readonly smooth?: true;
  /** Something built: its sharp edges are drawn and the light breaks there, also when the rest is round. */
  readonly built?: true;
  /** Without thickness, such as leaves: seen from both sides, never cut. */
  readonly sheet?: true;
  /** In sections and 3D documents its outline is never heavy. */
  readonly fine?: true;
  /** Never cut, such as a tree: a section shows the element whole when this point lies behind its line, else not at all. */
  readonly whole?: Pt;
}
/** Height z at point at, rising by rise[0] per mm of x and rise[1] per mm of y. */
export interface SlopePlane {
  readonly at: Pt;
  readonly z: Mm;
  readonly rise: Vec;
}

/** What place() and build() may use. Every question is remembered, so an answer that changes brings the asker up to date. */
export interface Ask {
  readonly story: StoryRecord;
  readonly storyAbove: StoryRecord | null;
  material(id: Id): MaterialRecord;
  composite(id: Id): CompositeRecord | null;
  /** Null when the element is gone, broken or doesn't offer this. A circle of questions also gives null and a warning. */
  of<A extends AbilityName>(id: Id, ability: A): AbilityMap[A] | null;
  /** Everything in the box that offers this. Asks again when anything in the box changes. */
  around<A extends AbilityName>(box: Box, ability: A): readonly { readonly id: Id; readonly value: AbilityMap[A] }[];
  /** Elements that name this one in their links, for example the switch that turns on this lamp. Asks again when a link is made or removed. */
  linkedBy(id: Id, link?: string): readonly { readonly id: Id; readonly link: string }[];
  /** This module's own project data. */
  data(id: Id): DataRecord | null;
  /** Another story, by id. Null when gone. */
  storyOf(id: Id): StoryRecord | null;
  /** A saved view, by id. Null when gone. */
  viewOf(id: Id): ViewRecord | null;
  /** A named place on another element, for example what a dimension measures to. */
  part(ref: PartRef): Part | null;
  /** The free stretch of a joined path around s, between the faces of the neighbours on that side. Known after joints, before holes. */
  clearRun(host: Id, side: Side, s: Mm): readonly [from: Mm, to: Mm] | null;
  /** Holes that sit in this element. Only in build(). */
  holes(): readonly HoleCut[];
}
/** What a hole takes out of its host. place() of a hole returns it; the host only sees this. */
export interface HoleCut {
  readonly id: Id;
  /** In a path host: along the host. */
  readonly s?: readonly [from: Mm, to: Mm];
  /** In an area host. */
  readonly region?: Region;
  readonly z: ZRange;
  /** False: the host stays closed here and the hole is drawn in the problem pen. */
  readonly fits: boolean;
}

// ───────────────────────────────────────────────────────────── 6. Module: one element, one folder

/**
 * The default export of modules/<name>/index.ts. The app finds the folders by itself.
 * Every function is pure: same input, same answer; no clock, no network, no storage, no memory between calls.
 * Input and output are plain data, so the same module can run in the closed space later.
 */
export interface ModuleSpec {
  readonly kind: Kind;
  /** Display name shown in menus and labels, e.g. "Wall". */
  readonly name?: string;
  /** Version of the settings. Goes up when their meaning changes. */
  readonly version: number;
  /** Interface version this module was written for. */
  readonly api: 1;
  readonly base: Shape['base'];
  /** Rules for the base shape. */
  readonly shapeRule: { readonly segments?: 'one' | 'many'; readonly curved?: boolean; /** Every point can have a height of its own. */ readonly heights?: true };
  readonly idPrefix: string;
  readonly labelPrefix: string;
  readonly defaultLayer: Id;
  readonly settings: readonly SettingDef[];
  /** What the type field points to, and the type used at first. */
  readonly typeFrom?: { readonly library: 'composite' | 'profile' | 'block'; readonly first: Id };
  readonly links?: readonly LinkDef[];
  readonly offers: readonly AbilityName[];
  /** True when the element takes part in layered joints. place() must then return a strip. */
  readonly joins?: true | 'own';
  /** Added (T58). Its bodies take part where elements overlap: the material with the higher priority keeps the place. Left out: it never cuts and is never cut. */
  readonly cuts?: true;

  /** Own position and size, before neighbours are looked at. */
  place(el: ResolvedElement, ask: Ask): Placed;
  /** Final result, after joints and holes. */
  build(el: ResolvedElement, placed: Placed, joined: Joined | null, ask: Ask): Built;
  /** How it looks in plan at one cut height. Asked once per cut that touches the element; the core trims the result to the cut's area. */
  plan(el: ResolvedElement, placed: Placed, joined: Joined | null, cut: Cut, ask: Ask): readonly PlanItem[];

  /** Settings that mean nothing with these values, such as the length of piles when there are none. The panel leaves them out. */
  hides?(set: Settings): readonly string[];
  /** One quiet line at the top of its settings, for what the app can't judge. */
  readonly note?: string;
  /** After every change to elements, in the same undo step: brings its elements in line with what stands around them. */
  follow?(tx: Tx, look: ModelView, changed: ReadonlyMap<Id, { readonly before?: AnyRecord; readonly after?: AnyRecord; readonly followed?: boolean }>): void;
  /** Where one element that was moved by hand to `at` comes to rest, such as with its back to a wall. Null: right there. */
  settle?(el: ElementRecord, at: Pt, look: ModelView): { readonly at: Pt; readonly angle: Deg } | null;
  /** Pulls a place that follows from the settings, such as a ridge, to another place in plan (`at`) or height (`z`, absolute). False: this part is pulled like any other. */
  pull?(tx: Tx, el: ElementRecord, part: PartName, to: { readonly at?: Pt; readonly z?: Mm }, look: ModelView): Refusal | void | false;
  readonly commands: readonly CommandSpec[];
  readonly tools: readonly ToolSpec[];
  /** From version n to n + 1. One entry for each older version. */
  readonly migrations?: readonly { readonly from: number; run(set: Settings): Settings }[];
  /** For elements named by type, such as doors: the name one with these settings gets beside the others. Changing its size then changes its name. */
  typeMark?(store: Pick<Store, 'get'>, set: Settings, others: readonly ElementRecord[]): string;
  /** Words this element adds for finding things, such as a room name. */
  readonly words?: readonly WordDef[];
  /** Extra right-click menu lines declared as data, so ui/ never names an element. */
  readonly contextMenu?: readonly ContextActionSpec[];
  /** Visual properties picture shown at the top of the panel, declared as data. */
  readonly picture?: PictureSpec;
  /** It is made of parts, and has a window to put them together. */
  readonly scheme?: SchemeSpec;
  /** Added: it has an outside and an inside, like a wall. For its own surfaces. */
  readonly faced?: true;
  /** Added: its top and bottom are always level, so one corner alone can't be pulled up. */
  readonly level?: true;
  /** Offered on the right-click menu of any element that can host this kind (e.g. "Add door here"). */
  readonly onHostMenu?: HostMenuSpec;
}

/** What is made of parts, seen from the front: s runs along it, z up from its foot. The scheme window draws it and changes it through settings only. */
export interface SchemeSpec {
  /** The settings that make it up, under their headings. */
  readonly keys: readonly (readonly [heading: string, keys: readonly string[]])[];
  view(el: ResolvedElement, seen: { readonly z: ZRange; readonly holes: readonly HoleCut[] }): readonly SchemePart[];
  /** What can be done with one part. */
  acts(el: ResolvedElement, part: PartName, seen: { readonly z: ZRange; readonly holes: readonly HoleCut[] }): readonly SchemeAct[];
  /** Settings that do nothing with these values. */
  hides?(set: Settings): readonly string[];
  /** The setting that keeps the changes by hand. */
  readonly own?: string;
  /** Added: the distances between its lines, shown beside the picture and changed by a click on one. */
  sizes?(el: ResolvedElement, seen: { readonly z: ZRange; readonly holes: readonly HoleCut[] }): readonly SchemeSize[];
  /** A line drawn by two points. */
  draw?(el: ResolvedElement, a: Pt, b: Pt): { readonly key: string; readonly value: Json };
}
/** area: where it is picked, and its outline. lines: what it is made of inside, when that is more. */
export interface SchemePart { readonly name: PartName; readonly what: string; readonly area: readonly Pt[]; readonly look: 'frame' | 'glass' | 'solid' | 'none'; readonly lines?: readonly (readonly Pt[])[] }
/** One distance: from and to along s (way 'along') or z ('up'). one changes only this one, all makes every one the same. Both give the settings for it. */
export interface SchemeSize { readonly name: string; readonly way: 'along' | 'up'; readonly from: Mm; readonly to: Mm; one(mm: Mm): Settings; all(mm: Mm): Settings }
/** Gives a setting a value, or a value made from a typed size. */
export interface SchemeAct { readonly name: string; readonly key: string; readonly on?: boolean; readonly value?: Json; readonly mm?: Mm; with?(mm: Mm): Json }

/** One right-click menu line declared by a module as data. */
export type ContextActionSpec =
  | { readonly label: string; readonly cmd: string; readonly icon?: string; readonly toggle?: string; readonly when?: { readonly key: string; readonly is?: Json; readonly not?: Json } }
  | { readonly label: string; readonly split: true }
  | { readonly label: string; readonly area: 'add' | 'cut' }
  | { readonly label: string; readonly tool: string }
  | { readonly label: string; readonly picker: 'type' | { readonly setting: string } };

/** Offered on right-click of a compatible host element. */
export interface HostMenuSpec {
  readonly label: string;
  readonly cmd: string;
  readonly requiresStrip?: true;
}

/** Record plus defaults: every setting has a value. */
export interface ResolvedElement {
  readonly id: Id;
  readonly kind: Kind;
  readonly shape: Shape;
  readonly type?: Id;
  /** The visible Element ID, such as the type mark of a door. */
  readonly label?: string;
  readonly links: { readonly [name: string]: PartRef };
  readonly edges: { readonly [part: PartName]: EdgeChange };
  readonly set: Settings;
}

export interface LinkDef {
  readonly name: string;
  /** Several links of this sort, saved as name.0, name.1 and so on. */
  readonly many?: true;
  /** Left out = any element will do. */
  readonly needs?: AbilityName;
  /** What happens to this element when the other one is deleted. */
  readonly whenGone: 'delete' | 'let-go';
  /** Shown in the Position section of the panel when present. */
  readonly label?: string;
}

/** Structure of one setting. Its plain-language text lives in about.ts and isn't loaded with the drawing screen. */
/** A setting that is chosen by picture, in one window for all types and parts. */
export interface Pictured {
  /** What can be chosen, with its name. Left out = the choices. */
  readonly values?: readonly (readonly [value: Json, name: string])[];
  /** Choices under a heading. */
  readonly groups?: readonly (readonly [name: string, values: readonly string[]])[];
  /** A small part is shown from near: how far along the element (0 to 1), how high above it begins, and how wide the view is. */
  readonly closeUp?: readonly [along: number, up: Mm, span: Mm];
  /** Seen from the other side, such as the inside of a window. */
  readonly behind?: boolean;
}

export interface SettingDef {
  readonly pictured?: Pictured;
  readonly key: string;
  readonly type: ValueType;
  readonly initial: Json;
  readonly min?: number;
  readonly max?: number;
  readonly choices?: readonly string[];
  /** With type 'choice': also accepts user-defined HatchRecord ids ("h-..."). */
  readonly allowOwnHatch?: true;
  /** With type 'choice': also accepts the id ("x...") of a DataRecord that is for this element. */
  readonly allowOwnData?: true;
  /** 'end': the value is [atStart, atEnd]. 'side': [left, right]. Reverse, mirror and split then handle it without the module's help. */
  readonly per?: 'end' | 'side';
  /** The value is an object by part name, such as { "edge.2": ... }. Mirror and plus and minus area then keep it at the right part, and it isn't copied to other elements. */
  readonly byPart?: true;
  readonly group: 'position' | 'shape' | 'build-up' | 'look' | 'label' | 'info';
  /** Not in the panel: it has its own command or tool. */
  readonly quiet?: true;
  /** The word shown instead of 0, when 0 means the usual size. */
  readonly zero?: string;
  /** Only this tool reads it, so it shows while that tool runs and never for a placed element. */
  readonly tool?: string;
  /** The other way round: only for a placed element, never while drawing one. */
  readonly placed?: true;
  /** It moves the top or the bottom up and down, so in 3D it can be pulled there. */
  readonly rises?: true;
}
export type ValueType =
  | 'mm' | 'deg' | 'number' | 'count' | 'choice' | 'yes-no' | 'text'
  | 'material' | 'composite' | 'layer' | 'element' | 'elements' | 'point' | 'points' | 'side' | 'end' | 'part' | 'where' | 'story' | 'settings' | 'object';

/** The default export of modules/<name>/about.ts. Loaded only for the AI guide and for tooltips. */
export interface ModuleAbout {
  readonly title: string;
  readonly summary: string;
  /** One entry for every setting. The check fails when one is missing. */
  readonly settings: { readonly [key: string]: Explained };
  readonly parts: { readonly [part: string]: string };
  readonly commands: { readonly [command: string]: CommandAbout };
}
export interface Explained {
  readonly means: string;
  readonly example: Json;
  readonly choices?: { readonly [choice: string]: string };
}
export interface CommandAbout {
  readonly does: string;
  readonly args: { readonly [arg: string]: string };
  /** A complete call that works on the module's sample drawing. The check runs it. */
  readonly example: CommandCall;
}

/** The default export of modules/<name>/samples.ts: material for the automatic check. */
export interface ModuleSamples {
  /** Small drawings in file format. Results are compared with golden.json beside it. */
  readonly drawings: { readonly [name: string]: string };
}

export interface Placed {
  /** What it takes out of HoleShape.also. */
  readonly also?: HoleCut;
  readonly box: Box;
  readonly z: ZRange;
  /** The line it was drawn by, lit while it is selected or new; a piece without length is a point. A strip has its axis for this. */
  readonly drawnBy?: readonly Piece[];
  /** The box or plane it fills, as lines in plan: shown dashed from its bottom to its top while it is selected. */
  readonly bounds?: readonly Piece[];
  /** Height of the plane it is measured from; `drawnBy` lies in it. Lit in sections and 3D too. */
  readonly refZ?: Mm;
  readonly strip?: Strip;
  /** The same for what joins only with its own kind, such as beams. */
  readonly bar?: Strip;
  readonly hole?: HoleCut;
  readonly offers: Partial<AbilityMap>;
}
/** At which height the plan is cut. Step 1 has one for the whole story, 1100 above its level. Later an area can have its own, for a mezzanine. */
export interface Cut {
  readonly z: Mm;
  /** Left out = everywhere no other cut applies. */
  readonly area?: Region;
  readonly mode?: 'cut' | 'down' | 'top';
  readonly otherStory?: true;
}
export interface Built {
  readonly offers: Partial<AbilityMap>;
  readonly parts: readonly Part[];
  readonly handles: readonly Handle[];
  readonly quantities: readonly Quantity[];
  readonly issues: readonly Issue[];
}
/** A named place others can snap to, measure from or refer to. */
export interface Part {
  readonly name: PartName;
  readonly at: Pt | Piece;
  readonly z?: ZRange;
  /** Heights where the piece begins and ends, when it lies somewhere else than at the bottom and the top. */
  readonly ends?: readonly [Mm, Mm];
  /** Heights at equal steps from begin to end, when it bends up or down between them. */
  readonly steps?: readonly Mm[];
}
export interface Handle {
  readonly name: PartName;
  readonly at: Pt;
  readonly kind: 'end' | 'corner' | 'edge' | 'middle';
  /** Height of the place, when it has one of its own. It can then be pulled up and down too. */
  readonly z?: Mm;
  /** It only moves square to this line. */
  readonly line?: Piece;
  /** The buttons for this place, instead of the usual ones: pulling this or another part, or a command. The first one runs at once. In the middle of an element they come after moving and turning. */
  readonly acts?: readonly { readonly name: string; readonly icon: string; readonly part?: PartName; readonly call?: CommandCall; /** Up and down, only in 3D. */ readonly rises?: true; /** It comes after the usual buttons of a node instead of replacing them. */ readonly beside?: true }[];
}
export interface Quantity {
  readonly key: string;
  readonly unit: 'mm' | 'm2' | 'm3' | 'kg' | 'count' | 'percent';
  readonly value: number;
  readonly mat?: Id;
}

export type ModuleSet = ReadonlyMap<Kind, ModuleSpec>;

/** core/module/host.ts: every call into a module goes through here. */
export interface ModuleHost {
  readonly modules: ModuleSet;
  /** Modules that are missing, too new, or switched off after failing. */
  readonly off: ReadonlyMap<Kind, string>;
  /** Never throws. A failure gives the placeholder and an issue; the third failure switches the module off until reload. */
  place(el: ResolvedElement, ask: Ask): Placed;
  build(el: ResolvedElement, placed: Placed, joined: Joined | null, ask: Ask): Built;
  plan(el: ResolvedElement, placed: Placed, joined: Joined | null, cut: Cut, ask: Ask): readonly PlanItem[];
  /** Dashed base shape with the kind's name, made from the shape alone. */
  placeholder(el: ElementRecord, why: string): { readonly built: Built; readonly plan: readonly PlanItem[] };
}

// ───────────────────────────────────────────────────────────── 6b. Study: a tool about the whole project

/**
 * The default export of studies/<name>/index.ts, found by itself like a module. It reads the whole model and draws nothing permanent:
 * schedules, quantities and prices, clash audit, sun study, rebar lists. Types only until the first one is needed, in Step 3.
 */
export interface StudySpec {
  readonly name: string;
  readonly version: number;
  readonly api: 1;
  readonly settings: readonly SettingDef[];
  /** Pure: same model, same answer. Runs only when asked. Facts from outside, such as prices or wind, come in through DataRecords. */
  run(look: ModelView, set: Settings): StudyResult;
  readonly commands: readonly CommandSpec[];
}
export interface StudyResult {
  readonly issues: readonly Issue[];
  readonly tables: readonly StudyTable[];
  /** Drawn over the plan while the study is open, such as shadows or clash marks. */
  readonly overlay: readonly PlanItem[];
}
export interface StudyTable {
  readonly name: string;
  readonly columns: readonly {
    readonly key: string;
    readonly title: string;
    readonly unit?: Quantity['unit'] | 'money';
    readonly editable?: 'text' | 'mm' | 'label';
    readonly settingKey?: string;
    readonly kind?: 'preview';
    readonly format?: 'm2' | 'm';
  }[];
  /** els: the elements behind a row, so a click selects them. */
  readonly rows: readonly { readonly cells: Settings; readonly els: readonly Id[]; readonly preview?: readonly PlanItem[] }[];
}

// ───────────────────────────────────────────────────────────── 7. Joints

/** A path made of parallel layers: what the joint solver works on. */
export interface Strip {
  readonly id: Id;
  readonly axis: Piece;
  /** From right to left: t0 < t1, and each t0 equals the previous t1. */
  readonly layers: readonly StripLayer[];
  readonly z: ZRange;
  readonly ends: readonly [start: StripEnd, end: StripEnd];
  /** The side whose finish wraps a free end when both sides have one. */
  readonly wrapFrom: Side;
}
export interface StripLayer {
  readonly t0: Mm;
  readonly t1: Mm;
  readonly mat: Id;
  readonly priority: number;
  /** Everything from the first core skin to the last one is core. No core skin at all = everything is core. */
  readonly core: boolean;
}
export interface StripEnd {
  readonly finish: 'wrap' | 'flush' | 'bare';
  /** True = the user said: do not join this end. */
  readonly apart?: true;
  /** The user's choice of which strip runs through here. Ignored when that strip isn't at this joint. */
  readonly through?: Id;
}

/** Result for one strip at one height. Regions of joined strips never overlap and leave no gap. */
export interface Joined {
  readonly id: Id;
  readonly slices: readonly JoinedSlice[];
}
export interface JoinedSlice {
  /** The heights over which the same strips meet. */
  readonly z: ZRange;
  readonly skins: readonly JoinedSkin[];
  readonly lines: readonly JoinedLine[];
  readonly ends: readonly [start: EndState, end: EndState];
}
export interface JoinedSkin {
  /** Index in Strip.layers. */
  readonly layer: number;
  readonly mat: Id;
  readonly region: Region;
}
export interface JoinedLine {
  readonly piece: Piece;
  /**
   * 'core': around the core, whatever is on the other side. 'face': a finish against open air.
   * 'skin': two materials that are both core or both finish. Lines inside one material are left out.
   */
  readonly kind: 'core' | 'face' | 'skin';
  /** Open air on the other side. At small scales only these are drawn, as one heavy outline. */
  readonly open: boolean;
  /** Index in Strip.layers of the skin on this side. */
  readonly layer: number;
  /** The strip on the other side, if any. The one with the lower id draws the line. */
  readonly other?: Id;
}
export interface EndState {
  readonly joint: 'free' | 'corner' | 'tee' | 'straight' | 'many';
  readonly with: readonly Id[];
}

/** Fixed tolerances, in one place. */
export interface JointTolerances {
  /** Ends this close share a joint; an end this close to a strip lands on it. 1 mm. */
  readonly meet: 1;
  /** Corner points closer than this become one. 0.05 mm. */
  readonly weld: 0.05;
  /** How far beside an edge the owner is tested. 0.02 mm. */
  readonly probe: 0.02;
  /** Directions this close to a straight line count as straight. 1 degree. */
  readonly straight: 1;
  /** Strips this close to parallel, on top of each other, don't join. 1 degree. */
  readonly overlap: 1;
  /** Corners sharper than this are cut square. 15 degrees. */
  readonly sharp: 15;
  /** At a blunt corner, faces that meet further away than this many thicknesses make a step. */
  readonly farMeet: 1.5;
}

/** core/joint/. Knows strips only. */
export interface JointApi {
  /** Joints among these strips. Pure. */
  nodes(strips: readonly Strip[]): JointMap;
  /** Strips whose result can change when this one changes, itself included. */
  neighbours(map: JointMap, id: Id): readonly Id[];
  solve(map: JointMap, id: Id): { readonly joined: Joined; readonly issues: readonly Issue[] };
  /** Who owns a point at a height. The rule everything else follows; also used by the tests. */
  ownerAt(map: JointMap, p: Pt, z: Mm): { readonly id: Id; readonly layer: number } | null;
}
export interface JointMap {
  readonly strips: ReadonlyMap<Id, Strip>;
  readonly joints: readonly JointNode[];
}
export interface JointNode {
  readonly at: Pt;
  readonly arms: readonly JointArm[];
}
export interface JointArm {
  readonly id: Id;
  /** Where on the strip. */
  readonly s: Mm;
  /** Direction away from the joint, along the strip. */
  readonly away: 'to-end' | 'to-start';
  readonly passes: boolean;
}

// ───────────────────────────────────────────────────────────── 8. Derived model and refresh

export interface Derived {
  readonly id: Id;
  readonly placed: Placed;
  readonly joined: Joined | null;
  readonly built: Built;
  /** One entry per cut that touches the element. */
  readonly plans: readonly { readonly cut: Cut; readonly items: readonly PlanItem[] }[];
  /** Added (T58). Its bodies before others took their place, when they did. built.offers.volume is what is left. */
  readonly whole?: readonly Solid[];
}

/** core/derive.ts */
export interface DeriveApi {
  /** Up to date for the store's current rev. Works out only what is needed. */
  of(id: Id): Derived | null;
  /** Everything touched since the last call, with old and new boxes for redrawing. */
  takeChanged(): readonly { readonly id: Id; readonly before: Box | null; readonly after: Box | null }[];
  /** The same model on a draft store; shares all results that don't differ. */
  onDraft(draft: Store): DeriveApi;
  issues(): readonly Issue[];
  planOn?(id: Id, story: Id): readonly PlanItem[];
}

/** Something that isn't right. Shown, never blocking, never saved. */
export interface Issue {
  readonly code: IssueCode;
  readonly level: 'error' | 'warning' | 'note';
  readonly els: readonly Id[];
  readonly at?: Pt;
  /** One plain sentence with the numbers in it. */
  readonly say: string;
}
export type IssueCode =
  | 'overlap' | 'too-short' | 'joint-fallback' | 'end-gap' | 'override-unused'
  | 'hole-does-not-fit' | 'holes-overlap' | 'not-closed'
  | 'reference-lost' | 'circle' | 'type-missing' | 'no-roof'
  | 'module-missing' | 'module-newer' | 'module-failed' | 'kept-line'
  /** A module's own code: "<kind>:<name>". */
  | `${string}:${string}`;

// ───────────────────────────────────────────────────────────── 9. Commands

/** What the toolbar, a shortcut, a test or an AI sends. Names come from tool-trees.md. */
export interface CommandCall {
  readonly cmd: string;
  readonly args: { readonly [arg: string]: ArgValue };
}
export type ArgValue = Json | Where | readonly Where[] | WhichSide | WhichEnd;

export interface CommandSpec {
  readonly name: string;
  readonly args: readonly ArgDef[];
  /**
   * 'model' changes the drawing and can't see the session. 'session' changes only what this window shows.
   * 'settings' reads or changes a setting (section 14). 'file' opens or saves.
   */
  readonly scope: 'model' | 'session' | 'settings' | 'file';
  /** 'no' = only the user can start it, for example restoring a backup. */
  readonly ai: 'yes' | 'no';
  /** Works on elements with one of these base shapes. Left out = any. Other shapes get a refusal with a reason. */
  readonly on?: readonly Shape['base'][];
  /** Model commands only. Writes through tx, or returns a refusal; then nothing is kept. */
  run?(tx: Tx, args: ResolvedArgs, look: ModelView): Refusal | void;
  /** Session, settings and file commands. */
  runSession?(args: ResolvedArgs, app: SessionApi): Promise<Refusal | void>;
}
export interface ArgDef {
  readonly name: string;
  readonly type: ValueType;
  readonly optional?: true;
  readonly many?: true;
  readonly choices?: readonly string[];
  /** With type 'choice': also accepts user-defined HatchRecord ids ("h-..."). */
  readonly allowOwnHatch?: true;
  readonly min?: number;
  readonly max?: number;
}
/** References are resolved to ids, points and sides before run() is called. */
export type ResolvedArgs = { readonly [arg: string]: Json | Pt | readonly Pt[] | PartRef | readonly PartRef[] };

/** What a model command may read. There is no selection, view or active story in it, on purpose. */
export interface ModelView {
  readonly store: Store;
  readonly derive: DeriveApi;
  readonly modules: ModuleSet;
  readonly geo: BandApi & RegionApi;
  readonly num: NumApi;
  readonly edit: EditApi;
  /** Only for pointing with the mouse, while a section is on screen: what counts is what was drawn in it (its story is the section) and what its picture shows. */
  readonly within?: Within | null;
  readonly story?: Id;
  readonly traceStory?: Id | null;
}
export interface Within {
  readonly id: Id;
  readonly points: readonly Pt[];
  readonly lines: readonly Piece[];
  readonly pointIds?: readonly (Id | undefined)[];
  readonly lineIds?: readonly (Id | undefined)[];
  boxOf?(id: Id): Box | null;
  at(p: Pt): Id | null;
}

export interface Refusal {
  readonly refused: RefusalCode;
  readonly say: string;
  /** Calls that would work instead. */
  readonly instead?: readonly CommandCall[];
  /** When a reference matched more than one thing. */
  readonly candidates?: readonly Candidate[];
}
export type RefusalCode =
  | 'unknown-command' | 'bad-argument' | 'out-of-range' | 'not-found' | 'ambiguous' | 'not-for-this-element'
  | 'zero-size' | 'locked' | 'changed-meanwhile' | 'user-is-editing' | 'only-by-user' | 'read-only'
  | 'module-off' | 'in-use' | 'nothing-to-undo' | 'failed';

export interface RunOptions {
  readonly by: Author;
  readonly title?: string;
  /** Work everything out and report, but keep nothing. */
  readonly dry?: boolean;
  /** The rev the caller last read. If a touched element changed since, the call is refused. */
  readonly basedOn?: number;
  /** Everything made here becomes one group, together with these elements that were made just before. */
  readonly group?: readonly Id[];
}

/** The answer to every run. Several calls together are one undo step: all or nothing. */
export type RunResult =
  | {
      readonly ok: true;
      readonly rev: number;
      readonly dry: boolean;
      readonly created: readonly ElementBrief[];
      /** Named in the call. */
      readonly changed: readonly ChangeBrief[];
      /** Not named, but changed to follow, such as an attached neighbour. */
      readonly followed: readonly ChangeBrief[];
      readonly removed: readonly Id[];
      /** Issues that are new or gone because of this run. */
      readonly newIssues: readonly Issue[];
      readonly solved: readonly Issue[];
      /** Says why, when nothing changed. */
      readonly note?: string;
    }
  | ({ readonly ok: false; readonly rev: number; /** Index of the call that failed. */ readonly call: number } & Refusal);

export interface ElementBrief {
  readonly id: Id;
  readonly kind: Kind;
  readonly label: string;
  /** For example "3000 long, bata ringan 100, h 3500". */
  readonly short: string;
}
export interface ChangeBrief {
  readonly id: Id;
  /** Setting or shape field, old value, new value. */
  readonly fields: readonly (readonly [field: string, before: Json, after: Json])[];
}

/** core/command/run.ts: the one door into the model. */
export interface CommandApi {
  readonly specs: ReadonlyMap<string, CommandSpec>;
  /** Model commands only. Finishes at once, so nothing can happen in between. */
  run(calls: readonly CommandCall[], options: RunOptions): RunResult;
  /** Any command. Model calls are passed to run() together; a session, settings or file command must be the only call. */
  send(calls: readonly CommandCall[], options: RunOptions): Promise<RunResult>;
  /** Same work on a draft: the result plus the drawing, for the live preview. */
  preview(calls: readonly CommandCall[]): { readonly result: RunResult; readonly derive: DeriveApi };
}

// ───────────────────────────────────────────────────────────── 10. Pointing at things by meaning

/** A reference that a person or an AI can write. Resolved against the model only, never against the screen. */
export type Where =
  | Pt
  /** An id ("w12"), an id with a part ("w12:end.start"), a label ("W-003") or a word a module adds ("KM", "axis B"). */
  | string
  /** A point along an element, from one end. */
  | { readonly on: Where; readonly from: EndName | { readonly near: Where }; readonly dist: Mm | 'middle' }
  /** The element that separates two things. */
  | { readonly between: readonly [Where, Where]; readonly kind?: Kind }
  | { readonly near: Where; readonly kind?: Kind; readonly within?: Mm }
  /** Crossing of two lines. */
  | { readonly cross: readonly [Where, Where] }
  /** Another place plus an offset. */
  | { readonly at: Where; readonly plus: Pt }
  | FindQuery;

/** A side of a path, by meaning instead of a flag. */
export type WhichSide = Side | 'outside' | 'inside' | { readonly toward: Where } | { readonly away: Where };
/** An end of a path, by meaning. */
export type WhichEnd = EndName | { readonly near: Where } | { readonly far: Where };

export interface Candidate {
  readonly ref: string;
  readonly short: string;
  readonly at: Pt;
}
export type Resolved<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly why: 'not-found' | 'ambiguous'; readonly say: string; readonly candidates: readonly Candidate[] };

export interface WhereApi {
  element(w: Where, look: ModelView): Resolved<PartRef>;
  elements(w: Where | readonly Where[], look: ModelView): Resolved<readonly PartRef[]>;
  point(w: Where, look: ModelView): Resolved<Pt>;
  side(w: WhichSide, of: PartRef, look: ModelView): Resolved<Side>;
  end(w: WhichEnd, of: PartRef, look: ModelView): Resolved<EndName>;
}

/** A word a module teaches the resolver. Returns every match; choosing is never the module's job. */
export interface WordDef {
  readonly example: string;
  match(text: string, own: readonly { readonly el: ResolvedElement; readonly built: Built }[]): readonly Candidate[];
}

export interface FindQuery {
  readonly find: {
    readonly kind?: Kind;
    readonly type?: Id | string;
    readonly layer?: Id | string;
    readonly story?: Id | string;
    readonly label?: string;
    readonly thickness?: Mm;
    /** Setting equals value. */
    readonly set?: Settings;
    readonly inside?: Box;
    readonly hasIssue?: boolean;
  };
}

// ───────────────────────────────────────────────────────────── 11. Tools: click sequences

/** A tool only collects arguments for one command. Preview, tracker, snapping, Esc, Tab and Enter are shared. */
export interface ToolSpec {
  readonly id: string;
  readonly command: string;
  readonly steps: readonly ToolStep[];
  /** After the last step: finish, start again, or continue from the last point until Enter or the first point. */
  readonly then: 'finish' | 'again' | 'chain';
  /** Ways to draw, such as 'single', 'chain', 'rectangle', 'curved'. */
  readonly mode?: string;
  /** Builds the calls from what is known so far. Null = nothing to preview yet. cursor fills the step in progress. */
  calls(known: ToolInput, cursor: Pt | null): readonly CommandCall[] | null;
  /** Settings this way of drawing always gives, so the panel shows what belongs to them. */
  readonly gives?: Settings;
  /** What stands beside the pointer while drawing. ends: a click here finishes it. */
  tells?(known: ToolInput, cursor: Pt, look: ModelView): { readonly say: string; readonly ends: boolean } | null;
}
export interface ToolStep {
  readonly key: string;
  readonly ask: 'point' | 'element' | 'part' | 'number';
  /** Which earlier step the tracker measures from. */
  readonly from?: string;
  readonly fields?: readonly TrackerField[];
  /** Clickable only when this is true. */
  readonly only?: { readonly base?: readonly Shape['base'][]; readonly part?: 'end' | 'edge' | 'corner'; readonly offers?: AbilityName };
  readonly optional?: true;
  /** Any number of points on elements, until Enter, a second click on the last one, or a click beside everything. They come in chain and sides. */
  readonly many?: true;
  /** The corners of an outline, each measured from the one before, until Enter, the first corner again or a second click on the last one. They come in chain. */
  readonly corners?: true;
  /** With corners: a line, not an outline. Two points are enough, and it doesn't close on its first one. */
  readonly open?: true;
  readonly prompt: string;
}
export type TrackerField = 'level' | 'length' | 'angle' | 'x' | 'y' | 'radius' | 'height' | 'width' | 'distance' | 'count' | 'spacing';
export type TransferPart = 'size' | 'material' | 'look' | 'layer';
export interface ToolInput {
  readonly points: { readonly [key: string]: Pt | undefined };
  readonly parts: { readonly [key: string]: PartRef | undefined };
  readonly numbers: { readonly [key: string]: number | undefined };
  /** Chain so far. */
  readonly chain: readonly Pt[];
  /** Places on the side or body of a wall, clicked in a step with many points: the whole wall is meant. */
  readonly sides?: readonly Pt[];
  /** The tool's current settings: picked up, chosen in the panel, or from a favorite. */
  readonly settings: { readonly kind?: Kind; readonly type?: Id; readonly layer?: Id; readonly set: Settings };
  readonly story: Id;
  readonly selection: readonly Id[];
  /** Which neighbours follow a change: true = all touching, false = none, list = only those ids. */
  readonly attached?: Attached;
  /** How much higher the place pointed at is than where it started. */
  readonly up?: Mm;
}
export type Attached = boolean | readonly Id[];

/** core/tool/runner.ts: a small state machine without any screen code. */
export interface ToolRunner {
  readonly state: Watchable<ToolState>;
  /** grip: the tool begins at this place of an element, without asking for it again. Another tool started from the same grip begins at the same place. */
  start(tool: string | ToolSpec, preset?: Partial<ToolInput>, grip?: Grip): void;
  /** value: what the pointer means for a step that asks for a number, such as a height in 3D. */
  /** caught: p is exactly a corner, middle, centre, crossing or on an edge that is seen in 3D, perhaps on another storey. */
  move(p: Pt, keys: { readonly shift: boolean; readonly value?: number; readonly caught?: 'corner' | 'middle' | 'centre' | 'crossing' | 'edge'; readonly z?: Mm; /** Height of the place pointed at, when it counts. */ readonly up?: Mm; /** The pointer runs up or down from the start. */ readonly upright?: boolean }): void;
  click(keys?: { readonly ctrl?: boolean }): void;
  /** Ctrl held or tapped while moving, rotating or mirroring. */
  setCtrl?(down: boolean, tap?: boolean): void;
  /** Digits, Tab, Enter, Backspace, Escape. */
  key(k: string): void;
  /** Turns what is being placed and what follows it. False when this tool places nothing that can turn. */
  turn?(by: Deg): boolean;
  /** Another way of drawing; the points clicked so far stay as far as it can take them. False when it can take none. */
  swap?(tool: string): boolean;
  /** The magic wand, held: what this tool would make along or around what is pointed at. False when it has none. */
  wand?(on: boolean): boolean;
}
/** A clicked place on a selected element, and what it means there: one node, one side, its top or base, or all of it. */
export interface Grip {
  readonly id: Id;
  readonly what: 'node' | 'side' | 'top' | 'base' | 'body';
  readonly part?: PartName;
  /** The exact place on the element. */
  readonly at: Pt;
  /** Where the pointer was. */
  readonly by: Pt;
  /** The side that is meant. */
  readonly line?: Piece;
  /** Only in 3D: the height of the place. The pointer moves in the level plane through it. */
  readonly z?: Mm;
  /** What a number asked here begins with. */
  readonly value?: number;
  /** Taken by a corner or an edge of its body, or by the box around it: all of it moves and turns from there, and nothing is stretched. */
  readonly blue?: 'node' | 'edge';
}
export interface ToolState {
  readonly tool: string | null;
  readonly step: number;
  readonly prompt: string;
  readonly tracker: readonly { readonly field: TrackerField; readonly value: number; readonly fixed: boolean; readonly typing: string | null }[];
  readonly snap: SnapHit | null;
  /** Points clicked so far in a step with many points. */
  readonly marks?: readonly Pt[];
  /** Hover-alignment marks kept while drawing or moving. */
  readonly hoverMarks?: readonly SnapMark[];
  readonly copying?: boolean;
  readonly copyCount?: number;
  readonly cursor?: Pt;
  /** The arrow keys choose an axis here. */
  readonly axes?: true;
  /** The axis it goes along now, locked by an arrow key or only found by the pointer. In a section, x runs along it. */
  readonly axis?: { readonly name: 'x' | 'y' | 'z'; readonly locked: boolean };
  /** Where a move started. */
  readonly from?: Pt;
  /** Height of the place it started from, and of the place pointed at. */
  readonly heights?: readonly [from: Mm, to: Mm];
  readonly preview: DeriveApi | null;
  readonly refusal: Refusal | null;
  /** What the tool tells about the line so far. */
  readonly says?: string;
}

export type SnapMark =
  | { readonly what: 'point'; readonly at: Pt; readonly dirs?: readonly Vec[]; readonly z?: Mm }
  | { readonly what: 'line'; readonly line: Piece };
export interface SnapHit {
  readonly at: Pt;
  readonly kind: 'end' | 'corner' | 'middle' | 'centre' | 'crossing' | 'edge' | 'guide' | 'horizontal' | 'vertical' | 'diagonal' | 'parallel' | 'perpendicular' | 'locked';
  readonly of?: PartRef;
  readonly guide?: Piece;
  readonly guides?: readonly Piece[];
  readonly label?: string;
  readonly lookAt?: Pt;
}
export interface SnapApi {
  /** radius is in mm at the current zoom. Point beats crossing beats line beats direction. */
  find(p: Pt, radius: Mm, from: Pt | null, look: ModelView, options: SnapOptions): SnapHit | null;
}
export interface SnapOptions {
  readonly on: boolean;
  readonly lockDirection: Vec | null;
  readonly skip: readonly Id[];
  /** The edit as it looks now: what stays where it is on a skipped element can be caught after all. */
  readonly after?: Pick<DeriveApi, 'of'> | null;
  readonly lastDirection: Vec | null;
  /** More directions to catch, such as those of the two sides at a corner. */
  readonly along?: readonly Vec[];
  readonly marks?: readonly SnapMark[];
  readonly prefer?: SnapHit | null;
}
export interface HitApi {
  /** Everything under the point, best first: handle, edge, body. Tab walks through the list. */
  at(p: Pt, radius: Mm, look: ModelView, among: 'all' | readonly Id[]): readonly HitResult[];
  box(b: Box, touch: boolean, look: ModelView): readonly Id[];
}
export interface HitResult {
  readonly id: Id;
  readonly part?: PartName;
  readonly what: 'handle' | 'edge' | 'body';
  readonly dist: Mm;
}

/** 'section': the picture of the section or elevation in ViewState.section, flat like the plan. */
export type ViewName = 'plan' | '3d' | 'iso' | 'section';
/** One shared state for all three views, so switching keeps the same place and size. */
export interface ViewState {
  readonly name: ViewName;
  /** The plan point in the middle of the screen; in 3D, the point the camera turns around. */
  readonly centre: Pt;
  /** Height of the 3D/isometric turning point. Left out = 1200 mm. */
  readonly centreZ?: Mm;
  readonly mmPerPixel: number;
  readonly story: Id;
  /** Which section or elevation is shown, for name 'section'. Then centre is [along its line, height]. */
  readonly section?: Id;
  /** Paper scale for line weights and hatches: 100 means 1:100. */
  readonly scale: number;
  /** Camera direction, remembered apart for '3d' and 'iso'. */
  readonly turn3d: Orbit;
  readonly turnIso: Orbit;
  readonly traceOn?: boolean;
  readonly traceStory?: Id | 'below' | 'above' | 'off';
  readonly showAbove?: boolean;
  /** Room labels visible in this view. Left out = true. */
  readonly roomLabels?: boolean;
  /** Moved section/view room label positions by element id. */
  readonly labelAt?: { readonly [id: Id]: Pt };
  readonly stories3d?: 'all' | 'up-to';
  /** Cuts the live 3D and isometric view open. Left out = off. */
  readonly cut3d?: View3dCut;
  readonly fade?: Fade;
  /** Datum/grid lines visible in this view. Default: true in plan/section, false in 3D/iso. */
  readonly showGrid?: boolean;
}
export interface Orbit {
  /** Compass direction the camera stands in, 0 = east, turning left. */
  readonly around: Deg;
  /** Height above or below the horizon, -88 to 88 (90 in plan). */
  readonly up: Deg;
}

/** What fills the canvas: the model, one sheet, or one master layout. */
export type Stage = { readonly at: 'model' } | { readonly at: 'sheet'; readonly sheet: Id } | { readonly at: 'master'; readonly master: Id } | { readonly at: 'schedule'; readonly study: string };

export interface PictureDim {
  readonly key: string;
  readonly view: 'section' | 'front' | 'plan';
  readonly axis: 'x' | 'y';
  readonly side: 'top' | 'bottom' | 'left' | 'right';
  readonly label?: string;
  readonly readOnly?: true;
  readonly fromFloor?: true;
}
export interface PictureHotspot {
  readonly id: string;
  readonly view: 'section' | 'front' | 'plan';
  readonly key: string;
  readonly kind: 'ref' | 'toggle' | 'cycle' | 'layer';
  readonly choices?: readonly string[];
  readonly tip: string;
}
export interface PictureSpec {
  readonly views: readonly ('section' | 'front' | 'plan')[];
  readonly dims: readonly PictureDim[];
  readonly hotspots: readonly PictureHotspot[];
  readonly hides?: readonly string[];
}

/** What this window shows. Only session commands and the interface see it. */
export interface SessionApi {
  readonly selection: Watchable<readonly Id[]>;
  readonly view: Watchable<ViewState>;
  readonly stage: Watchable<Stage>;
  setStage(s: Stage): void;
  readonly snapOn: Watchable<boolean>;
  readonly picked: Watchable<ToolInput['settings'] | null>;
  /** While true, a click takes one member instead of its whole group. */
  readonly suspended: Watchable<boolean>;
  suspendGroups(on: boolean): void;
  /** While groups are active, their other members come along. */
  select(ids: readonly Id[], how: 'replace' | 'add' | 'toggle'): void;
  setView(v: Partial<ViewState>): void;
  readonly settings: SettingsApi;
  setSnap(on: boolean): void;
  setPicked(p: ToolInput['settings'] | null): void;
  readonly files: SyncApi;
  open(path: string): Promise<OpenResult>;
}

/** core/edit/: one file per tool, each working on base shapes. */
export interface EditApi {
  /** Takes out the piece of a path around a place, between its two nearest crossings. */
  cutPiece(tx: Tx, id: Id, at: Pt, look: ModelView): Refusal | void;
  /** up: also that much higher. look: a single one comes to rest where its module says (`settle`). */
  move(tx: Tx, ids: readonly Id[], by: Vec, keep: boolean, up?: Mm, look?: ModelView): Refusal | void;
  rotate(tx: Tx, ids: readonly Id[], centre: Pt, by: Deg, keep: boolean): Refusal | void;
  /** A mirrored path also swaps its start and end, so its left side stays its left side. */
  mirror(tx: Tx, ids: readonly Id[], a: Pt, b: Pt, keep: boolean): Refusal | void;
  multiply(tx: Tx, ids: readonly Id[], how: MultiplySpec): Refusal | void;
  stretch(tx: Tx, handle: PartRef, to: Pt, attached: Attached, look: ModelView, keep?: boolean): Refusal | void;
  split(tx: Tx, ids: readonly Id[], at: Pt | readonly [Pt, Pt] | 'crossings', look: ModelView): Refusal | void;
  trim(tx: Tx, end: PartRef, to: PartRef, both: boolean, look: ModelView): Refusal | void;
  offset(tx: Tx, of: PartRef, distance: Mm, side: Side, look: ModelView): Refusal | void;
  addCorner(tx: Tx, edge: PartRef, at: Pt, look: ModelView, attached?: Attached): Refusal | void;
  removeCorner(tx: Tx, corner: PartRef, look: ModelView, attached?: Attached): Refusal | void;
  roundCorner(tx: Tx, corner: PartRef, radius: Mm, look: ModelView, attached?: Attached): Refusal | void;
  chamferCorner(tx: Tx, corner: PartRef, distance: Mm, look: ModelView, attached?: Attached): Refusal | void;
  curveEdge(tx: Tx, edge: PartRef, turn: Deg, attached?: Attached): Refusal | void;
  /** Added: a round element gets another radius around the same centre, or another arc in degrees from the same start. 360 is a full circle. */
  round?(tx: Tx, id: Id, to: { readonly radius?: Mm; readonly arc?: Deg }, attached?: Attached): Refusal | void;
  /** null removes the change. */
  heightChange(tx: Tx, edge: PartRef, change: EdgeChange | null): Refusal | void;
}
export type MultiplySpec =
  | { readonly way: 'row'; readonly by: Vec; readonly count: number; readonly spacing: 'each' | 'total' }
  | { readonly way: 'grid'; readonly by: readonly [Vec, Vec]; readonly count: readonly [number, number] }
  | { readonly way: 'around'; readonly centre: Pt; readonly angle: Deg; readonly count: number; readonly spacing: 'each' | 'total' };

// ───────────────────────────────────────────────────────────── 12. Drawing

/** Pens and fills are roles, not colours. The drawing style turns them into weight and colour at the moment of painting. */
export type PenRole = 'cut' | 'edge' | 'skin' | 'hatch' | 'below' | 'above' | 'reference' | 'problem' | 'placeholder';

/** One thing to draw, in plan millimetres. Screen, SVG picture and later PDF use the same list. */
export type PlanItem = PlanShape & {
  /** 'fine': only where finishes are drawn apart (1:50). 'merged': only where they aren't (1:100). Left out: always. */
  readonly when?: 'fine' | 'merged';
  /** Painted after everything else and solid, such as a column over the wall lines under it. */
  readonly over?: true;
  /** A plan point. The geometry around it is in paper millimetres, so it keeps its size on paper at any scale. */
  readonly paper?: Pt;
};
export type PlanShape =
  | { readonly t: 'line'; readonly pieces: readonly Piece[]; readonly pen: PenRole; readonly part?: PartName; /** Normalized distance behind cut plane (0 nearest, 1 farthest) for fade. */ readonly depth?: number; /** Drawn on screen only (omitted from layout/PDF unless printable). */ readonly screenOnly?: true }
  | { readonly t: 'fill'; readonly region: Region; readonly fill: 'cut' | 'surface' | 'white'; readonly mat: Id; /** With fill "cut": the hatch of the material on white, for what isn't structure. */ readonly bare?: true; /** Instead of the usual colour. */ readonly colour?: string; /** Lines at paper size over the fill. */ readonly hatch?: HatchId; /** The line the hatch of a cut runs along, from corner to corner: it turns and bends with it, and meets that of the next one at its ends. */ readonly run?: Piece; /** Flat shading bucket (0 dark, 1 light, 2 top) for DrawStyle.tone. */ readonly tone?: 0 | 1 | 2; /** Floor/ceiling room tone band in sections, shown only when DrawStyle.tone.roomBand is true. */ readonly roomBand?: true; /** Source element id for DrawColour.only selective colouring. */ readonly el?: Id; /** Sharp vector cast shadow fill, painted with blended DrawStyle.shadow colour. */ readonly shadow?: true }
  | { readonly t: 'text'; readonly at: Pt; readonly text: string; /** Height on paper. */ readonly size: Mm; readonly angle: Deg; readonly align: 'left' | 'centre' | 'right'; readonly bold?: true; /** Keeps the lines behind it away. For centred, level text. */ readonly clear?: true };

export interface DrawTone {
  readonly top: string;
  readonly light: string;
  readonly dark: string;
  /** Light tone band at floor and ceiling inside rooms seen in section. */
  readonly roomBand?: boolean;
}
export interface DrawShadow {
  readonly on: boolean;
  /** Compass direction the sun shines from (degrees, 0 = east, turning left). Preset: 135 (upper left). */
  readonly from: Deg;
  /** Sun altitude above horizon (degrees). Preset: 45. */
  readonly up: Deg;
  /** Fill colour for shadow (grey or colour). */
  readonly colour: string;
  /** Opacity / darkness 0..1. */
  readonly strength: number;
  /** Cast shadows inside closed rooms in plan. Left out = false. */
  readonly insideRooms?: boolean;
}
export interface DrawColour {
  /** Override ink colour for all drawing lines (except cut/problem when overridden). */
  readonly lines?: string;
  /** Paper field colour behind the view. */
  readonly paper?: string;
  /** Only these element ids keep their material colours; all others stay lines. */
  readonly only?: readonly Id[];
  /** Line colour used over dark faces/paper (e.g. light ink in dark-ground look). */
  readonly lightOnDark?: string;
}

export interface DrawStyle {
  readonly id: Id;
  readonly name?: string;
  /** Width on paper in mm, and colour. */
  readonly pens: { readonly [R in PenRole]: { readonly width: Mm; readonly colour: string; readonly dash?: readonly Mm[] } };
  readonly poche: 'solid' | 'hatch' | 'white' | 'colour';
  /** Single fill colour used when poche === 'colour'. */
  readonly cutColour?: string;
  /** Draw hatch lines over cut colour when poche === 'colour'. Left out = false. */
  readonly cutHatch?: boolean;
  /** Distance fading for lines and patterns behind the cut plane. */
  readonly fade?: Fade;
  /** Flat architectural face tones (top, light side, dark side). */
  readonly tone?: DrawTone;
  /** Sharp vector shadow settings. */
  readonly shadow?: DrawShadow;
  /** Colour overrides (lines, paper field, selective highlight). */
  readonly colour?: DrawColour;
  /** Show material surface patterns in 3D documents by default for this look. */
  readonly surface3d?: boolean;
  /** Finish lines are merged into the outline at this scale and smaller: 100 means 1:100. */
  readonly mergeFinishFrom: number;
}

/** draw/canvas.ts: two stacked canvases. 'base' holds the drawing, 'live' the selection, preview and snap marker. */
export interface CanvasApi {
  attach(base: HTMLCanvasElement, live: HTMLCanvasElement): void;
  /** Redraws only these areas of the base canvas in the next frame. */
  repaint(areas: readonly Box[] | 'all'): void;
  repaintLive(): void;
}
/** draw/backdrop.ts: the dots or lines behind the drawing. A screen aid: never saved in a drawing, never an element, never called a grid axis. */
export interface BackdropApi {
  paint(ctx: CanvasRenderingContext2D, view: ViewState): void;
  /** Nearest backdrop point, when snapping to it is on. Lowest snap priority. */
  snap(p: Pt, radius: Mm): Pt | null;
}
/** draw/svg.ts: works without a browser. */
export interface SvgApi {
  picture(items: ReadonlyMap<Id, readonly PlanItem[]>, box: Box, style: DrawStyle, options: { readonly scale: number; readonly ids: boolean; readonly widthPx: number }): string;
}

// ───────────────────────────────────────────────────────────── 13. The six AI tools

/** ai/tools.ts. The same functions serve the headless way, the live helper and the later panel. */
export interface AiTools {
  /** Which elements match. Short list by default; fields picks what to add. */
  find(q: { readonly where: Where | readonly Where[]; readonly fields?: readonly string[]; readonly limit?: number }): FindResult;
  /** Without a topic: a one-page index. With one: a command, a kind, an element or a part of the guide. */
  describe(q: { readonly topic?: string }): Promise<string>;
  run(q: { readonly calls: readonly CommandCall[]; readonly dry?: boolean; readonly basedOn?: number; readonly title?: string; /** Added (T67): a few words on what is being done, for the card. */ readonly say?: string }): Promise<RunResult>;
  look(q: { readonly as: 'text' | 'picture'; readonly story?: Where; readonly around?: Where; readonly margin?: Mm; readonly ids?: boolean }): Promise<LookResult>;
  check(q: { readonly els?: readonly Where[] }): { readonly rev: number; readonly issues: readonly Issue[]; readonly checked: number };
  /** Undoes the last step only if an AI made it. */
  undo(q: { readonly rev: number }): RunResult;
}
export type FindResult =
  | { readonly ok: true; readonly rev: number; readonly total: number; readonly items: readonly (ElementBrief & { readonly fields?: Settings })[]; /** Says why, when total is 0. */ readonly note?: string }
  | ({ readonly ok: false; readonly rev: number } & Refusal);
export type LookResult =
  | { readonly rev: number; readonly text: string }
  | { readonly rev: number; readonly mime: 'image/svg+xml' | 'image/png'; readonly data: string; readonly box: Box };

/** headless.ts: the whole model without a browser. Tests, file work by AI, and the live app all start from this. */
export interface Headless {
  readonly store: Store;
  readonly derive: DeriveApi;
  readonly commands: CommandApi;
  readonly ai: AiTools;
  readonly host: ModuleHost;
  toText(): string;
}
export type OpenHeadless = (text: string | null, modules: readonly ModuleSpec[]) =>
  | { readonly ok: true; readonly model: Headless; readonly notes: readonly Issue[] }
  | { readonly ok: false; readonly reason: string };

/** Messages between the page and the local helper. Built right after Step 1; fixed here so nothing blocks it. */
export type LinkMessage =
  /** Page first. key = which pairing it belongs to; null on the first visit. */
  | { readonly m: 'hello'; readonly v: 1; readonly key: string | null; readonly nonce: string }
  /** First visit: the AI shows the user a 12-character code from the helper; the user pastes it into the app. Only a proof of it (HMAC-SHA-256) is ever sent. */
  | { readonly m: 'pair'; readonly nonce: string }
  | { readonly m: 'proof'; readonly nonce: string; readonly mac: string }
  | { readonly m: 'ready'; readonly mac: string; readonly project: string; readonly rev: number }
  | { readonly m: 'call'; readonly id: number; readonly tool: keyof AiTools; readonly input: Json }
  | { readonly m: 'reply'; readonly id: number; readonly output: Json }
  | { readonly m: 'bye'; readonly why: string };

// ───────────────────────────────────────────────────────────── 14. Settings and units

/** 'personal' follows the user to every project. 'project' is saved in the project file and can be undone. */
export type SettingScope = 'personal' | 'project';

export interface SettingKeys {
  /** Added (T64): or the name of a folder in themes/. Added (T66): surprise, another one of them at every start. 'system' is from before T66 and now means light. */
  'theme': 'light' | 'dark' | 'system' | 'surprise' | (string & {});
  'workspace.docks': { readonly [dock: string]: 'open' | 'closed' };
  'workspace.panelSide': Side;
  'workspace.size': 'compact' | 'normal';
  /** What a tool draws in one go becomes a group. */
  'workspace.autoGroup': boolean;
  /** Added (2 January 2027): the accent colour of Light and Dark, as #aabbcc. Only its hue is taken over; a style brings its own. */
  'accent': string;
  /** Added (T66). Motion of the interface, and the pixel light beside the project name: alive = always there, quiet = only when it has something to say. */
  'motion.on': boolean;
  'motion.light': 'alive' | 'quiet' | 'off';
  /** Added (T67). Colour of the waves while an AI works. own = the colour of the theme. */
  'motion.waves': 'own' | 'dusk' | 'grey';
  'units.length': 'mm' | 'cm' | 'm';
  'units.decimals': 0 | 1 | 2 | 3;
  'backdrop.look': 'off' | 'dots' | 'lines';
  'backdrop.spacing': Mm;
  /** 0 to 1. */
  'backdrop.strength': number;
  'backdrop.snap': boolean;
  /** 'soft' = a gentle gradient. 'colour' uses scene.skyColour. */
  'scene.sky': 'plain' | 'soft' | 'colour';
  'scene.skyColour': string;
  'scene.ground': GroundLook | boolean;
  'scene.groundColour': string;
  'scene.groundLevel': Mm;
  'scene.shadows': boolean;
}
/** How the ground plane is drawn in 3D: solid, see-through, or off. */
export type GroundLook = 'solid' | 'see-through' | 'off';
export type SettingKey = keyof SettingKeys;

/** settings/settings.ts. The panel only calls this; so do commands and AI. */
export interface SettingsApi {
  get<K extends SettingKey>(key: K): SettingKeys[K];
  /** Personal: at once, not an undo step. Project: one undo step. */
  set<K extends SettingKey>(key: K, value: SettingKeys[K]): Refusal | void;
  reset(key: SettingKey): void;
  watch<K extends SettingKey>(key: K): Watchable<SettingKeys[K]>;
  readonly defs: readonly SettingInfo[];
}
export interface SettingInfo {
  readonly key: SettingKey;
  readonly scope: SettingScope;
  readonly type: ValueType;
  readonly initial: Json;
  readonly min?: number;
  readonly max?: number;
  readonly choices?: readonly Json[];
}
/** "BIM Studio/settings.json" and its copy in the browser. Each value carries the time it was set; on merging, the newest wins per key. */
export interface PersonalSettingsFile {
  readonly settings: 1;
  readonly values: { readonly [key: string]: { readonly v: Json; readonly at: number } };
}

/** core/units.ts: the only place where another unit exists. Everything behind it is mm. */
export interface UnitApi {
  /** For reading: 3500 becomes "3500", "350" or "3.50". */
  show(mm: Mm, unit: SettingKeys['units.length'], decimals: number): string;
  /** For typing: "3.5" in metres becomes 3500. Accepts sums, and a unit typed after the number. */
  parse(text: string, unit: SettingKeys['units.length']): Mm | null;
}

// ───────────────────────────────────────────────────────────── 15. 3D and isometric: one scene, two cameras

/** What 3D needs from an element. Made from Built.offers.volume by the core; a module writes no 3D code of its own. */
export interface SolidInput {
  readonly id: Id;
  readonly solids: readonly Solid[];
}

/** view3d/scene.ts: loaded after the plan is on screen. The only part that may import three.js. */
export interface SceneApi {
  /** Makes the scene once, hidden, and warms it up in small pieces of idle time. */
  prepare(canvas: HTMLCanvasElement): Promise<void>;
  /** Puts these ids on the list; the work waits until the scene is visible. null = all. */
  stale(ids: readonly Id[] | null): void;
  /** Rebuilds what is stale, sets the camera and paints one frame. */
  show(view: ViewState, selection: readonly Id[], source: (id: Id) => SolidInput | null, scene: SceneLook): void;
  /** Stops everything: no frames, no timers. Memory stays. */
  hide(): void;
  /** One frame, after a camera move or a new selection. There is no running loop. */
  repaint(view: ViewState, selection: readonly Id[]): void;
  pick(xPixel: number, yPixel: number): Id | null;
  /** Opens the model along planes, and lets what is far away fade. For the next frame. */
  open(cuts: readonly SceneCut[], fade: Fade): void;
  readonly ready: boolean;
}
export interface SceneLook {
  readonly sky: SettingKeys['scene.sky'];
  readonly skyColour: string;
  readonly ground: GroundLook | boolean;
  readonly groundColour: string;
  readonly groundLevel: Mm;
  readonly shadows: boolean;
  /** Where the sun stands. Left out = a fixed pleasant light. Later worked out from the location, date and time. */
  readonly sun?: Orbit;
  colourOf(mat: Id): string;
  /** Added: the picture on a material and its real size. Nothing = its colour. */
  pictureOf?(mat: Id): { readonly src: string; readonly size: readonly [Mm, Mm] } | null;
}
/** A plane that opens the live 3D view. */
export interface SceneCut {
  readonly at: readonly [Mm, Mm, Mm];
  /** Into the half that stays. */
  readonly normal: readonly [number, number, number];
  readonly scale: number;
  /** It is in the hand: quick before complete. */
  readonly moving?: boolean;
  priority(mat: Id): number;
  /** Null: filled solid. */
  hatchOf(mat: Id): { readonly id: HatchId; readonly record?: HatchRecord } | null;
}
