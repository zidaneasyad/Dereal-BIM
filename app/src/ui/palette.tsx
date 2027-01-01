import { computed } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ElementRecord, Grip, Pt, ToolSpec } from '../contracts';
import { linksOf, spotOf } from '../core/edit/stretch';
import { outer, whole } from '../core/group';
import { sidesAt } from '../core/tool/grip';
import { Icon } from './icons';
import { model, mouse, screenOf, seat, seatTracker } from './stage';
import { app, call, has, human, inSection, live, onSheet, palette, run, selected, session, size } from './state';
import { allItems, quickCommands, runQuick, stop, takeUp, wayOf } from './tools';

/** One icon. tool: goes on from the clicked spot. once: done at once, so stepping through with F passes it by. */
export interface Action { readonly name: string; readonly icon: string; readonly tool?: string; readonly keep?: true; readonly attached?: boolean; readonly once?: true; readonly on?: boolean; run?(): void; /** Its own tool for this spot. */ from?(g: Grip): { readonly spec: ToolSpec; readonly grip: Grip } | null }
/** What the 3D part adds once it is there: more actions, and where a spot is on screen. */
export const extras: { of?(g: Grip, plan: readonly Action[]): readonly Action[]; at?(g: Grip): readonly [number, number] | null } = {};

const MOVE: Action = { name: 'Move', icon: 'move', tool: 'edit.move' }, COPY: Action = { name: 'Copy', icon: 'copy', tool: 'edit.move', keep: true };
const ROTATE: Action = { name: 'Rotate', icon: 'rotate', tool: 'edit.rotate' };
const CURVE: Action = { name: 'Curve this side', icon: 'arcm', tool: 'edit.curveEdge.curve' };
const AREA: readonly Action[] = [{ name: 'Add an area', icon: 'plusarea', tool: 'edit.addArea' }, { name: 'Take away an area', icon: 'minusarea', tool: 'edit.cutArea' }];
const QICON: Record<string, string> = { reverse: 'flip', flip: 'flip', hinge: 'mirror', centre: 'onlines', attach: 'lock', detach: 'unlock' };

const specOf = (a: Action) => app.toolSpecs.find((t) => t.id === a.tool) ?? allItems().filter((i) => i.id === a.tool).map(wayOf)[0];

/** Join or leave apart, at an end that meets something. */
function jointHere(el: ElementRecord, i: 0 | 1, met: boolean): Action[] {
  const cmd = `${el.k}.jointOverride`, apart = has(cmd) && (app.resolve(el).set.joint as readonly string[])[i] === 'apart';
  return apart || (met && has(cmd)) ? [{ name: apart ? 'Join' : 'Leave apart', icon: apart ? 'corner' : 'split', run: () => { run(call(cmd, { el: el.id, end: i ? 'end' : 'start', do: apart ? 'auto' : 'apart' })); } }] : [];
}
/** Quick one-click commands declared by the module of an element, applied to all selected elements of that kind. */
function quickActions(el: ElementRecord): Action[] {
  const same = selected.value.filter((e) => e.k === el.k), targets = same.length ? same : [el], ids = targets.map((e) => e.id);
  return quickCommands(el.k).flatMap((c): Action[] => {
    const m = app.host.modules.get(el.k)?.contextMenu?.find((x) => 'cmd' in x && x.cmd === c.name);
    if (m && 'when' in m && m.when) {
      const v = app.resolve(el).set[m.when.key];
      if ((m.when.is !== undefined && v !== m.when.is) || (m.when.not !== undefined && v === m.when.not)) return [];
    }
    const tail = c.name.replace(/^.*\./, '');
    const icon = (m && 'icon' in m && m.icon) || QICON[tail] || 'flip';
    const on = m && 'toggle' in m && m.toggle ? targets.every((e) => Boolean(app.resolve(e).set[m.toggle!])) : false;
    return [{ name: m?.label ?? human(tail), icon, ...(on && { on }), run: () => runQuick(c.name, ids) }];
  }).slice(0, 3);
}
/** What this spot allows. The first one runs at once. */
export const actionsAt = (g: Grip): readonly Action[] => (g.z !== undefined && extras.of ? extras.of(g, inPlace(g)) : inPlace(g));
function inPlace(g: Grip): readonly Action[] {
  const el = app.store.element(g.id);
  if (!el) return [];
  const { base } = el.shape, area = base === 'area', rule = app.host.modules.get(el.k)?.shapeRule;
  if (g.what === 'node') {
    const spot = spotOf(el, g.part), i = spot?.at === 'end' ? spot.i : null;
    const met = i !== null && !!app.derive.of(el.id)?.joined?.slices.some((s) => s.ends[i].joint !== 'free');
    const m = model(), inGrp = !session.suspended.value && !!outer(app.store, el.id);
    const allLinks = i !== null && base === 'path' ? linksOf(m, el) : null;
    const grpLinks = i !== null && base === 'path' && inGrp ? linksOf(m, el, new Set(whole(app.store, [el.id]))) : null;
    const hasLink = (l: ReturnType<typeof linksOf> | null) => !!l && (l.same[i!]!.length > 0 || l.landers.length > 0);
    const alt: Action[] = hasLink(grpLinks)
      ? [{ name: 'Move only this one', icon: 'ungroup', tool: 'edit.stretch', attached: false }]
      : hasLink(allLinks)
        ? [{ name: 'Move with its neighbours', icon: 'group', tool: 'edit.stretch', attached: true }]
        : [];
    const canCorner = i === null || allLinks?.same[i]!.length === 1;
    // A node the element works out itself, such as the end of a ridge.
    const acts = app.derive.of(el.id)?.built.handles.find((h) => h.name === g.part)?.acts;
    const own = acts?.filter((a) => !a.rises).map(({ name, icon, part, call: c }): Action => (c ? { name, icon, once: true, run: () => { run(c); } } : { name, icon, tool: 'edit.stretch', from: (x) => ({ spec: app.toolSpecs.find((t) => t.id === 'edit.stretch')!, grip: { ...x, part: part ?? x.part } }) }));
    if (own && !acts!.some((a) => a.beside)) return own;
    if (spot?.at === 'whole') return [{ name: 'Move this node', icon: 'node', tool: 'edit.stretch' }, MOVE, ROTATE];
    return [{ name: 'Move this node', icon: 'node', tool: 'edit.stretch' },
      ...alt,
      ...(canCorner ? [{ name: 'Round', icon: 'round', tool: 'edit.roundCorner' }, { name: 'Chamfer', icon: 'chamfer', tool: 'edit.chamferCorner' }, { name: 'Remove this node', icon: 'nodeout', tool: 'edit.removeCorner', once: true as const }] : []),
      ...(own ?? []),
      ...(i === null ? [] : jointHere(el, i, met)), MOVE, ROTATE];
  }
  if (g.what === 'side') {
    const push: Action = { name: 'Push this side', icon: 'push', tool: 'edit.stretch' };
    if (base === 'hole') return [push];
    if (base === 'area' && spotOf(el, g.part)?.at !== 'edge') return [{ ...push, name: 'Move this line' }];
    const m = model(), inGrp = !session.suspended.value && !!outer(app.store, el.id);
    const hasSide = (l: ReturnType<typeof linksOf>) => l.same[0].length > 0 || l.same[1].length > 0 || l.landers.length > 0 || l.onto.some(Boolean);
    const alt: Action[] = base === 'path' && el.shape.pts.length === 2
      ? inGrp && hasSide(linksOf(m, el, new Set(whole(app.store, [el.id]))))
        ? [{ name: 'Move only this one', icon: 'ungroup', tool: 'edit.stretch', attached: false }]
        : hasSide(linksOf(m, el))
          ? [{ name: 'Move with its neighbours', icon: 'group', tool: 'edit.stretch', attached: true }]
          : []
      : [];
    return [push, ...alt, { name: 'Add a node here', icon: 'nodein', tool: 'edit.addCorner' }, ...(rule?.curved === false ? [] : [CURVE]), ...(g.line?.turn ? [{ name: 'Straighten this side', icon: 'line', tool: 'edit.curveEdge.straighten', once: true as const }] : []),
      ...(area ? [{ name: 'Offset all sides', icon: 'offset', tool: 'edit.offset' }, ...AREA] : []), MOVE, ROTATE,
      ...(g.z !== undefined ? quickActions(el) : [])].filter((a) => a.run || specOf(a));
  }
  // Seen from the side, turning and mirroring in plan mean nothing.
  const side = inSection.value && el.story !== inSection.value, acts = (g.what === 'body' || g.what === 'top') && !g.blue ? app.derive.of(el.id)?.built.handles.find((h) => h.name === g.part)?.acts ?? [] : [];
  if (side) return [MOVE, COPY];
  return [
    ...(base === 'hole' ? [{ name: 'Move along', icon: 'move', tool: 'edit.stretch' }, COPY] : [MOVE, ROTATE, ...acts.map(({ name, icon, part }): Action => ({ name, icon, tool: 'edit.stretch', from: (x) => ({ spec: app.toolSpecs.find((t) => t.id === 'edit.stretch')!, grip: { ...x, what: 'node', part: part ?? x.part } }) })), COPY, { name: 'Mirror', icon: 'mirror', tool: 'edit.mirror' }]),
    ...(area ? AREA.filter(specOf) : []),
    // What its own tool can do to an element that is there, such as cutting a hole in this floor.
    ...allItems().flatMap((i) => (i.draws && i.id === el.k ? i.specs.filter((s) => s.steps[0]?.ask === 'element' && s.steps[0].only?.base?.includes(base)).map((s): Action => ({ name: human(s.mode ?? i.name), icon: 'opening', tool: s.id })) : [])),
    ...quickActions(el),
  ];
}
export function runAction(a: Action, g: Grip) {
  const own = a.from?.(g), spec = own ? own.spec : specOf(a);
  if (a.run) { stop(); a.run(); }
  else if (spec) takeUp(g, spec, a.name, !!a.keep, own?.grip, a.attached);
}
/** A click on something selected acts at once. */
export function begin(g: Grip) { const [first] = actionsAt(g); if (first) runAction(first, g); }

const list = computed(() => (palette.value ? actionsAt(palette.value.grip) : []));
/** F: the next action from the same spot. V, in 3D: flat, or up and down. False when none is running. */
export function nextAction(turn: boolean): boolean {
  const p = palette.value, all = list.value.filter((a) => a.tool && !a.once), at = all.findIndex((a) => a.name === p?.now), up = (a: Action | undefined) => a?.icon === 'updown';
  const next = turn ? all.find((a) => up(a) !== up(all[at])) : all[(at + 1) % all.length];
  if (p && next && (!turn || p.grip.z !== undefined)) runAction(next, p.grip);
  return !!p;
}

let el: HTMLElement | null = null, aside: Grip | null = null;
/** The way this spot is mostly pulled: a side square to itself, a corner through its middle. */
function pullOf(g: Grip): Pt {
  if (g.line) return [g.line.a[1] - g.line.b[1], g.line.b[0] - g.line.a[0]];
  const el = g.what === 'node' && app.store.element(g.id), [u, v = [0, 0]] = el ? sidesAt(el, g.part) : [];
  return u ? [v[0] - u[0], v[1] - u[1]] : [0, 0];
}
/** Beside the spot, never straight left, right, above or below it, nor on the way it is pulled. */
function place() {
  const p = palette.value;
  if (!el || !p) return;
  const w = list.value.length * 31 + 9;
  el.classList.toggle('aside', aside === p.grip);
  // Once the pointer has gone further, it waits under the tools, out of the way.
  if (aside === p.grip) return seat(el, w, 40, (size.value[0] - w) / 2, 0, 0, 0);
  const [x, y] = screenOf(p.grip), { at } = p.grip, by = pullOf(p.grip), m = 40 * session.view.value.mmPerPixel / (Math.hypot(...by) || 1), [u, v] = screenOf({ ...p.grip, at: [at[0] + by[0] * m, at[1] + by[1] * m] });
  seat(el, w, 40, x, y, 18, (u - x) * (v - y) < -1 ? 22 : -62);
}
/** Crossed on the way to somewhere else, without a click: it was in the way. */
const from = { far: 0 };
function crossing(e: PointerEvent, leaves: boolean) {
  const p = palette.value;
  if (!p) return;
  const [x, y] = screenOf(p.grip), far = Math.hypot(e.clientX - x, e.clientY - y);
  if (!leaves) from.far = far;
  else if (far > from.far + 20) { aside = p.grip; place(); }
}
/** The pointer moved while an action runs. */
export function clearWay() {
  const p = palette.value;
  if (!p || !el || aside === p.grip) return;
  const r = el.getBoundingClientRect(), [x, y] = screenOf(p.grip), far = 90;
  if (mouse.x < Math.min(r.left, x) - far || mouse.x > Math.max(r.right, x) + far || mouse.y < Math.min(r.top, y) - far || mouse.y > Math.max(r.bottom, y) + far) { aside = p.grip; place(); }
}
export function Palette() {
  const ref = useRef<HTMLDivElement>(null), p = palette.value;
  const copying = !!live(app.tools.state).value.copying;
  if (p) live(session.view).value;
  useLayoutEffect(() => { el = ref.current; place(); seatTracker(); });
  if (!p || onSheet.value) return null;
  const lit = copying && (p.now === 'Move' || p.now === 'Move along') ? 'Copy' : !copying && p.now === 'Copy' ? (list.value.some((a) => a.name === 'Move along') ? 'Move along' : 'Move') : p.now;
  return <div ref={ref} id="pal" class="surface g2" role="toolbar" aria-label="Change here" onPointerEnter={(e) => crossing(e, false)} onPointerLeave={(e) => crossing(e, true)}>
    {list.value.map((a) => <button key={a.name} class={a.name === lit ? 'btn g2 lit' : a.on ? 'btn g2 on' : 'btn g2'} aria-label={a.name} aria-pressed={a.name === lit || !!a.on} data-tip={a.name} data-key={a.icon === 'updown' ? 'V' : a.name === lit ? 'F: next' : undefined} onClick={() => runAction(a, p.grip)}><Icon name={a.icon} /></button>)}
  </div>;
}
