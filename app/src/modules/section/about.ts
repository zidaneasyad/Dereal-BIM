import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Section / Elevation',
  summary: 'Live section cut or elevation marker that generates a 2D view from the 3D building.',
  settings: {
    roomLabels: { means: 'Shows room names in the section.', example: true },
    labelAt: { means: 'Places of room labels I moved. Use section.roomLabel.', example: {  } },
    name: { means: 'Marker name shown on the view.', example: 'A-A' },
    looks: { means: 'Side of the line the view looks toward (left or right).', example: 'left' },
    depth: { means: 'View depth in mm (0 shows everything).', example: 0 },
    width: { means: 'Horizontal range: everything or limited to line length.', example: 'everything' },
    marker: { means: 'Display as section or elevation marker.', example: 'section' },
  },
  parts: { 'end.start': 'Start of cut line.', 'end.end': 'End of cut line.' },
  commands: {
    'elevation.four': { does: 'Makes four elevations around the building at once.', args: { layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings by name.' }, example: { cmd: 'elevation.four', args: {  } } },
    'section.roomLabel': { does: 'Moves the label of one room in one section, or puts it back.', args: { section: 'Section id or label.', room: 'Room id or name.', at: 'New place [along, height] in the section, in mm.', reset: 'True: back to its usual place.' }, example: { cmd: 'section.roomLabel', args: { section: 'sc1', room: 'z1', reset: true } } },
    'section.draw': {
      does: 'Places a section cut line.',
      args: { path: 'Two points [start, end] in mm.', toward: 'Point on the viewed side.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings overrides.' },
      example: { cmd: 'section.draw', args: { path: [[0, 2000], [6000, 2000]], toward: [3000, 4000] } },
    },
    'elevation.draw': {
      does: 'Places an elevation line outside the building.',
      args: { path: 'Two points [start, end] in mm.', toward: 'Point on the viewed side.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings overrides.' },
      example: { cmd: 'elevation.draw', args: { path: [[0, -2000], [6000, -2000]], toward: [3000, 0] } },
    },
    'section.flip': { does: 'Flips which side a section or elevation looks toward.', args: { els: 'Section/elevation ids.' }, example: { cmd: 'section.flip', args: { els: 'sc1' } } },
  },
};
export default about;
