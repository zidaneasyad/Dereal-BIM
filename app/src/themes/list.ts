/** The only place that names a theme. Its folder is loaded when it's picked. */
import type { Skin } from './now';

export interface ThemeCard { readonly name: string; /** Dock, drawing and the colour of what runs. */ readonly colours: readonly [dock: string, ink: string, running: string, onRunning: string, canvas: string]; readonly load: () => Promise<{ readonly default: Skin }> }
export const THEMES: { readonly [id: string]: ThemeCard } = {
  brutalist: { name: 'Brutalist', colours: ['#a5a29b', '#141413', '#ff5a1f', '#141413', '#d9d7d2'], load: () => import('./brutalist') },
  nusantara: { name: 'Nusantara', colours: ['#1d120b', '#ffbe4d', '#ffb43a', '#2b190e', '#faf4e6'], load: () => import('./nusantara') },
};
