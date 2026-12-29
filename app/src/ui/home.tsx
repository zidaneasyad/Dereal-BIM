/** Home page: all projects from browser and Drive as calm cards, newest first. Appears at once without waiting for Drive. */
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { StoredFile } from '../contracts';
import { masterUi } from './later';
import { app, call, enterDrawing, has, live, run, say } from './state';

const items = signal<readonly StoredFile[]>([]);
const thumbs = signal<ReadonlyMap<string, string>>(new Map());

const nameOf = (f: StoredFile) => f.path.replace(/\.dbim$/, '');
const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

async function refresh() {
  const [list, map] = await Promise.all([app.projects(), app.loadThumbs()]);
  items.value = list;
  thumbs.value = map;
}

export function Home() {
  const drive = live(app.driveName).value;
  useEffect(() => { void refresh(); }, [drive]);

  const onNew = async () => { if (await app.startEmpty()) { enterDrawing(); try { if (localStorage.getItem('bim-studio.master-std')) masterUi.call((mu) => mu.applyStandardMaster()); } catch {} } };
  const onOpen = () => { if (has('file.open')) run(call('file.open')); };
  const openCard = async (f: StoredFile) => {
    if (f.path === app.path) enterDrawing();
    else {
      const r = await app.openProject(f.path);
      if (!r.ok) say.value = r.say;
    }
  };

  return <main id="home" aria-label="Projects">
    <div class="home-in">
      <header class="home-hd">
        <h1>Projects</h1>
        <div class="home-acts">
          <button class="act main g2" onClick={onNew}>New project</button>
          <button class="act g2" onClick={onOpen}>Open file</button>
        </div>
      </header>
      {items.value.length > 0 && <div class="home-grid">
        {items.value.map((f) => {
          const pic = thumbs.value.get(f.path);
          return <button key={f.path} class="card surface g2" onClick={() => openCard(f)}>
            <div class="card-pic">{pic && <img src={svgUrl(pic)} alt="" />}</div>
            <div class="card-meta">
              <span class="nm">{nameOf(f)}</span>
              <time>{dateOf(f.stamp.modified)}</time>
            </div>
          </button>;
        })}
      </div>}
    </div>
  </main>;
}
