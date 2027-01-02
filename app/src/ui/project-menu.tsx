/** Lazy project menu popover, loaded when the project menu button is clicked or prefetched on idle. */
import type { StoredFile } from '../contracts';
import { signal } from '@preact/signals';
import { Field, Option } from './fields';
import { app, call, has, live, menu, openLibrary, rev, run, say, toggleMenu } from './state';
import { connectDrive, downloadCopy, newProject, openFile, saveFile, test50Changes } from './docks';

const files = signal<{ readonly others: readonly StoredFile[]; readonly copies: readonly StoredFile[] }>({ others: [], copies: [] });
const nameOf = (f: StoredFile) => f.path.replace(/\.dbim$/, ''), timeOf = (f: StoredFile) => new Date(f.stamp.modified).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const Files = ({ title, list, words }: { title: string; list: readonly StoredFile[]; words: (f: StoredFile) => string }) => (list.length ? <>
  <div class="hr" /><div class="cap">{title}</div>
  {list.map((f) => <Option key={f.path} name={words(f)} k={words === nameOf ? timeOf(f) : undefined} run={() => { menu.value = null; void app.openProject(f.path).then((r) => { if (!r.ok) say.value = r.say; }); }} />)}
</> : null);

export function openProject(by: Element) {
  Promise.all([app.projects(), app.files.backups()]).then(([all, copies]) => { files.value = { others: all.filter((f) => nameOf(f) !== app.store.project.header.name).slice(0, 10), copies: copies.slice(0, 5) }; });
  toggleMenu({
    id: 'file', by, place: 'down', width: 280,
    body: () => {
      const s = live(app.files.state).value;
      const drive = live(app.driveName).value;
      return <>
        {has('file.rename') && <><div class="cap">Name</div><div class="pad"><Field label="Project name" text={(rev.value, app.store.project.header.name)} take={(name) => { run(call('file.rename', { name })); return name; }} /></div><div class="hr" /></>}
        {!drive ? <Option name="Connect Google Drive folder" run={() => connectDrive(true)} />
          : s.at === 'browser-only' && s.needsPermission ? <>
              <Option name="Reconnect Drive" run={() => connectDrive(false)} />
              <Option name="Change Google Drive folder" k={drive} run={() => connectDrive(true)} />
            </>
          : <Option name="Change Google Drive folder" k={drive} run={() => connectDrive(true)} />}
        <div class="hr" />
        {has('file.new') && <Option name="New project" k="Ctrl+N" run={newProject} />}
        {has('file.open') && <Option name="Open file" k="Ctrl+O" run={openFile} />}
        {has('file.save') && <Option name="Save now" k="Ctrl+S" run={saveFile} />}
        {has('file.save') && <Option name="Download copy" run={downloadCopy} />}
        {has('library.composite') && <Option name="Composites and materials" run={() => openLibrary('composites')} />}
        {has('library.model') && <Option name="Import" run={() => openLibrary('import')} />}
        {import.meta.env.DEV && <><div class="hr" /><Option name="Test: 50 quick changes" run={test50Changes} /></>}
        <Files title="Projects" list={files.value.others} words={nameOf} />
        <Files title="Earlier versions, open as a copy" list={files.value.copies} words={timeOf} />
      </>;
    },
  });
}
