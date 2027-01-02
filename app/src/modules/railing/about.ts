import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Railing / Fence',
  summary: 'Balcony railing, glass/bar railing, slatted garden fence, or solid panel fence. Can host gates.',
  settings: {
    railJoin: { means: 'How the rail meets the posts.', example: 'by style', choices: { 'by style': 'As usual for this style.', 'over posts': 'Rail runs over the posts.', 'between posts': 'Rail stops at each post.' } },
    handrail: { means: 'A second rail to hold on to.', example: false },
    handHeight: { means: 'Its top above the walking line in mm.', example: 900 },
    handSide: { means: 'Its side, seen along the path.', example: 'left' },
    handSize: { means: 'Its diameter in mm.', example: 42 },
    handGap: { means: 'Free space between it and the railing in mm.', example: 50 },
    baseOffset: { means: 'Base offset above home story in mm.', example: 0 },
    sideOffset: { means: 'Side offset from drawn path in mm.', example: 0 },
    style: { means: 'Start style: balcony, glass, bars, fence, or panel.', example: 'fence' },
    height: { means: 'Total height in mm (0 uses style default).', example: 0 },
    infill: { means: 'Infill: by style, balusters, glass, bars, slats, solid, or none.', example: 'by style' },
    postShape: { means: 'Post shape: by style, square, or round.', example: 'by style' },
    postSize: { means: 'Post width/diameter in mm (0 uses style).', example: 0 },
    postSpacing: { means: 'Target spacing between posts in mm (0 uses style).', example: 0 },
    railProfile: { means: 'Top rail profile: rectangle or round.', example: 'rectangle' },
    railWidth: { means: 'Top rail width in mm (0 uses style).', example: 0 },
    railHeight: { means: 'Top rail height in mm (0 uses style).', example: 0 },
    bottomGap: { means: 'Clear gap below infill in mm.', example: 60 },
    material: { means: 'Primary material id or name.', example: 'm-hollow' },
    showPosts: { means: 'Show posts in plan.', example: true },
    posts: { means: 'Manual post edits (add/move/drop) managed by railing.post.', example: null },
  },
  parts: { ref: 'Railing path line.', 'edge.0': 'First segment.', 'end.start': 'Start end.', 'end.end': 'End end.' },
  commands: {
    'railing.draw': {
      does: 'Draws a railing or fence along a straight, curved, or sloped path.',
      args: { on: 'Edge of something to stand on, such as the side of a stair; give this instead of path.', path: 'List of [x, y] points.', turns: 'Arc turn angles in degrees per segment.', heights: 'Elevation per point in mm.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings overrides.' },
      example: { cmd: 'railing.draw', args: { path: [[0, 0], [4000, 0]], set: { style: 'fence' } } },
    },
    'railing.post': {
      does: 'Adds, moves, or removes one post by distance along the railing.',
      args: { el: 'Railing id or label.', do: 'add, move, or remove.', at: 'Distance from start in mm.', to: 'New distance for move in mm.' },
      example: { cmd: 'railing.post', args: { el: 'rl1', do: 'add', at: 1200 } },
    },
  },
};
export default about;
