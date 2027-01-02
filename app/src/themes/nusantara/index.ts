import type { Skin } from '../now';
import { icons } from './icons';
import './look.css';

export default {
  mode: 'light', beside: 64, icons, fonts: ['500 13px Mulish'],
  canvas: { canvas: '#faf4e6', dot: '#dccfae', accent: '#27408f', soft: '#dbe0f0', selectHatch: '#8192c6', refLine: '#c2410c' },
  selected: ['#c2cbe8', '#27408f', '#27408f'],
} satisfies Skin;
