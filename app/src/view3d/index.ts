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
 * Camera moves take a ViewState and return a new one, to hand to session.setView:
 *   pan(view, dxPixels, dyPixels)
 *   zoomAt(view, px, py, factor, [width, height])     factor above 1 goes away
 *   orbit(view, dxPixels, dyPixels, centreOf(selection))      3D
 *   nextCorner(view, 1 | -1, centreOf(selection))             isometric, F4 again
 *   groundAt(view, px, py, [width, height])           plan point under a pixel, null on the sky
 */
export { centreOf, scene, snapshot } from './scene';
export { groundAt, nextCorner, orbit, pan, zoomAt } from './orbit';
