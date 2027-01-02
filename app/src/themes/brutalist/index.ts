import type { Skin } from '../now';
import { icons } from './icons';
import './look.css';

export default {
  mode: 'light', icons, fonts: ['500 13px Archivo'],
  canvas: { canvas: '#d9d7d2', dot: '#b3b0aa', accent: '#c73a04', soft: '#f6d9cb', selectHatch: '#dd7a52', refLine: '#006a75' },
  selected: ['#f3c3ad', '#c73a04', '#c73a04'],
} satisfies Skin;
