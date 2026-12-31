/**
 * 3D and isometric. The screen loads this file with import(); nothing else in here is meant to be imported.
 *
 *   await scene.prepare(canvas)                   once, in idle time
 *   scene.stale(changedIds)                       after edits; also removed ids (source then returns null)
 *   scene.show(view, selection, source, look)     on switching in, and after edits or settings
 *   scene.repaint(view, selection)                after a camera move or a new selection
 *   scene.pick(clientX, clientY)                  the element under the pointer
 *   scene.hide()                                  on leaving
 *
 * Editing. All of these use the view last given to show() or repaint():
 *   pickAt(clientX, clientY, among?)              element, exact place, direction of the face
 *   toScreen([x, y, z])                           client pixels of a point
 *   onPlane(clientX, clientY, z)                  plan point on a level plane
 *   onUpright(clientX, clientY, planPoint)        height on an upright line
 *   preview(changedIds, draftSource, selection)   one frame of an edit going on
 *   preview(null, source, selection)              after the commit, or to drop it
 *
 * Camera moves take a ViewState and return a new one, to hand to session.setView:
 *   pan(view, dxPixels, dyPixels)
 *   zoomAt(view, px, py, factor, [width, height])     factor above 1 goes away
 *   orbit(view, dxPixels, dyPixels, centreOf(selection))      3D
 *   nextCorner(view, 1 | -1, centreOf(selection))             isometric, F4 again
 *   groundAt(view, px, py, [width, height])           plan point under a pixel, null on the sky
 */
export { centreOf, isKept, isOccluded3d, onFace, onPlane, paintCut, onUpright, pickAt, preview, scene, setDatums, snapSolid, toScreen, type DatumSeg3 } from './scene';
export type { Hit3, P3, Snap3 } from './pointer';
export { groundAt, nextCorner, orbit, pan, turnTo, zoomAt } from './orbit';
