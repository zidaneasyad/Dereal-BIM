/** The user's own library, in this browser. What a project uses is copied into the project, so a project never needs the library to open. */
import { createStore, del, set, values } from 'idb-keyval';
import type { Credit, Json } from '../contracts';
import { sha256 } from '../file/browser';
import type { Draft } from './take';

export interface OwnItem {
  /** Of its content: the same thing saved twice is there once. */
  readonly id: string;
  readonly kind: Draft['kind'];
  readonly name: string;
  readonly credit: Credit;
  /** What the command of the project gets. */
  readonly values: { readonly [key: string]: Json };
  /** Kept for later: normal and roughness of a surface. */
  readonly more?: { readonly [key: string]: string };
  readonly thumb?: string;
  readonly added: number;
}
const db = () => createStore('bim-studio-library', 'items');
export const listOwn = async () => (await values<OwnItem>(db())).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
export const dropOwn = (id: string) => del(id, db());
export async function saveOwn(name: string, credit: Credit, draft: Draft, thumb?: string): Promise<OwnItem> {
  const item = await itemOf(name, credit, draft);
  const full = { ...item, ...(thumb && { thumb }), added: Date.now() };
  await set(item.id, full, db());
  return full;
}
export async function itemOf(name: string, credit: Credit, d: Draft): Promise<Omit<OwnItem, 'added'>> {
  const content: { readonly [key: string]: unknown } = d.kind === 'object'
    ? { size: d.made.size, bodies: d.made.bodies, white: d.made.white, outline: d.made.outline, lines: d.made.lines, parts: d.raw.parts.length ? d.raw.parts.map(({ name, colour, glass }) => ({ name, colour, ...(glass && { glass }) })) : [{ name: 'Body', colour: '#d9dde2' }] }
    : d.kind === 'surface' ? { colour: d.colour, pictureData: d.picture } : d.kind === 'hatch' ? { size: d.hatch.size, lines: d.hatch.lines } : { ...d.row };
  const hash = (await sha256(new TextEncoder().encode(JSON.stringify([content, d.kind === 'surface' ? d.size : 0])))).slice(0, 16);
  const more = d.kind === 'object' ? { hash } : d.kind === 'surface' ? { picture: { hash: (await sha256(new TextEncoder().encode(d.picture))).slice(0, 16), name, size: d.size } } : {};
  return { id: `${d.kind}-${hash}`, kind: d.kind, name, credit, values: { ...content, ...more, ...(Object.keys(credit).length && { credit }) } as OwnItem['values'], ...(d.kind === 'surface' && Object.keys(d.maps).length && { more: d.maps as Record<string, string> }) };
}
