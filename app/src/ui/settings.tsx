import { useEffect, useState } from 'preact/hooks';
import type { SettingKey, SettingKeys } from '../contracts';
import { BLUE } from '../themes/accent';
import { THEMES } from '../themes/list';
import { type Skin, skinOf, surprise, wear } from '../themes/now';
import { Num, Row, Seg, Switch, type Choice } from './fields';
import { Icon } from './icons';
import { wipe } from './motion';
import { Section } from './panel';
import { fold, gear, isOpen, say, session, setting, viewName } from './state';

const put = <K extends SettingKey>(key: K, v: SettingKeys[K]) => {
  const no = session.settings.set(key, v);
  if (no) say.value = no.say;
  return !no;
};
const words = <const T,>(...list: readonly (readonly [T, string])[]): Choice<T>[] => list.map(([v, name]) => ({ v, name }));
function Choose<K extends SettingKey>({ k, label, list }: { k: K; label: string; list: readonly Choice<SettingKeys[K]>[] }) {
  return <Seg label={label} value={setting(k)} list={list} set={(v) => put(k, v)} />;
}
const OnOff = ({ k, label }: { k: 'workspace.autoGroup' | 'motion.on' | 'backdrop.snap' | 'scene.shadows'; label: string }) =>
  <Row label={label}><Switch label={label} on={setting(k)} set={(v) => put(k, v)} /></Row>;

const SKY = [['#d3e0ec', 'Pale blue'], ['#eee3d2', 'Warm'], ['#dcdcd8', 'Grey'], ['#c9d6cb', 'Green'], ['#34445a', 'Dusk'], ['#121316', 'Night']] as const;
const SOIL = [['#e6e6e1', 'Neutral'], ['#cfd6c0', 'Grass'], ['#ddd1bd', 'Sand'], ['#c6c6c2', 'Paving'], ['#8f9a86', 'Dark green'], ['#4a4844', 'Soil']] as const;
function Colours({ k, list, label }: { k: 'scene.skyColour' | 'scene.groundColour'; list: readonly (readonly [string, string])[]; label: string }) {
  return <Row label=""><div class="swt" role="group" aria-label={label}>{list.map(([c, name]) =>
    <button key={c} class={`g2 ${setting(k) === c ? 'on' : ''}`} style={{ background: c }} aria-label={name} aria-pressed={setting(k) === c} data-tip={name} onClick={() => put(k, c)} />)}</div></Row>;
}

const ACCENTS = [[BLUE, 'Blue'], ['#7a3fd1', 'Violet'], ['#c22f86', 'Pink'], ['#c2540a', 'Orange'], ['#2c7a3f', 'Green'], ['#0b7480', 'Teal']] as const;
function Accent() {
  const at = setting('accent'), mine = !ACCENTS.some(([c]) => c === at);
  // A style is drawn with its own colours.
  if (setting('theme') !== 'light' && setting('theme') !== 'dark') return <Row label="Accent"><span class="say">Comes with the style</span></Row>;
  return <Row label="Accent"><div class="swt" role="group" aria-label="Accent">{ACCENTS.map(([c, name]) =>
    <button key={c} class={`g2 ${at === c ? 'on' : ''}`} style={{ background: c }} aria-label={name} aria-pressed={at === c} data-tip={name} onClick={() => put('accent', c)} />)}
    <label class={`own g2 ${mine ? 'on' : ''}`} data-tip="Any colour"><input type="color" aria-label="Any colour" value={at} onInput={(e) => put('accent', e.currentTarget.value)} /></label>
  </div></Row>;
}

/** Pointing at a theme shows it in the whole app, a click keeps it, Esc or leaving goes back. */
function Themes() {
  const at = setting('theme'), plain = at === 'light' || at === 'dark', [skins, show] = useState<{ readonly [id: string]: Skin | null }>({});
  const look = (id: string) => void wear(id, false), back = () => void wear(session.settings.get('theme'));
  useEffect(() => {
    void Promise.all(Object.keys(THEMES).map(async (id) => [id, await skinOf(id)] as const)).then((l) => show(Object.fromEntries(l)));
    return back;
  }, []);
  return <>
    <div class="row"><Seg label="Theme" value={plain ? at : 'surprise'} again="surprise" list={words(['light', 'Light'], ['dark', 'Dark'], ['surprise', 'Surprise me'])}
      set={(v) => wipe(async () => { if (v === 'surprise') surprise(); put('theme', v); await wear(v); })} /></div>
    {!plain && <div class="thms" role="group" aria-label="Styles" onPointerLeave={back}>{Object.entries(THEMES).map(([id, { name }]) => {
      const skin = skins[id];
      return <button key={id} class={`thm g2 ${at === id ? 'on' : ''}`} aria-label={name} aria-pressed={at === id} onPointerEnter={() => look(id)} onFocus={() => look(id)} onBlur={back} onClick={() => put('theme', id)}>
        <span class="piece" data-skin={id}>{skin && ['wall', 'door', 'stair'].map((n) => <span key={n} class={`slot ${n === 'door' ? 'run' : ''}`}><Icon name={n} of={skin} /></span>)}</span>
        <span>{name}</span>
      </button>;
    })}</div>}
    <Accent />
  </>;
}

/** Every change shows at once, so there is no Save button. */
export function SettingsPanel() {
  const unit = setting('units.length'), look = setting('backdrop.look'), sky = setting('scene.sky'), flat = viewName.value === 'plan' || viewName.value === 'section', strength = setting('backdrop.strength');
  return <>
    <header><Icon name="gearicon" /><h1>Settings</h1><button class="btn g2" aria-label="Close" data-tip="Close" data-key="Esc" onClick={() => { gear.value = false; }}><Icon name="cross" small /></button></header>
    <Section id="s.workspace" title="Workspace" open>
      <Row label="Top dock"><Switch label="Top dock" on={isOpen('top')} set={() => fold('top')} /></Row>
      <Row label="Bottom dock"><Switch label="Bottom dock" on={isOpen('bottom')} set={() => fold('bottom')} /></Row>
      <Row label="Properties"><Switch label="Properties" on={isOpen('props')} set={() => fold('props')} /></Row>
      <Row label="Navigator"><Switch label="Navigator" on={isOpen('nav')} set={() => fold('nav')} /></Row>
      <Row label="Panel side"><Choose k="workspace.panelSide" label="Panel side" list={words(['left', 'Left'], ['right', 'Right'])} /></Row>
      <Row label="Size"><Choose k="workspace.size" label="Size" list={words(['compact', 'Compact'], ['normal', 'Normal'])} /></Row>
      <OnOff k="workspace.autoGroup" label="Auto-group" />
    </Section>
    <Section id="s.theme" title="Theme" open>
      <Themes />
    </Section>
    <Section id="s.motion" title="Motion" open>
      <OnOff k="motion.on" label="Motion" />
      {setting('motion.on') && <>
        <Row label="Pixel light"><Choose k="motion.light" label="Pixel light" list={words(['alive', 'Alive'], ['quiet', 'Quiet'], ['off', 'Off'])} /></Row>
        <Row label="AI waves"><Choose k="motion.waves" label="AI waves" list={words(['own', 'Theme'], ['dusk', 'Dusk'], ['grey', 'Grey'])} /></Row>
        <i class="waves" aria-hidden="true" />
      </>}
    </Section>
    <Section id="s.units" title="Units" short={`${unit}, ${setting('units.decimals')} decimals`} open>
      {/* Another unit brings its own decimals, so no millimetre is hidden unless I ask. */}
      <Row label="Length"><Seg label="Length" value={unit} list={words(['mm', 'mm'], ['cm', 'cm'], ['m', 'm'])}
        set={(v) => { put('units.length', v); put('units.decimals', ({ mm: 0, cm: 1, m: 3 } as const)[v]); }} /></Row>
      <Row label="Decimals"><Choose k="units.decimals" label="Decimals" list={words([0, '0'], [1, '1'], [2, '2'], [3, '3'])} /></Row>
      <Row label="Angle"><span class="say">Degrees</span></Row>
    </Section>
    <Section id={`s.backdrop.${flat}`} title="Background grid" short={{ off: 'Off', dots: 'Dots', lines: 'Lines' }[look]} open={flat}>
      <Row label="Show"><Choose k="backdrop.look" label="Show" list={words(['off', 'Off'], ['dots', 'Dots'], ['lines', 'Lines'])} /></Row>
      <Row label="Spacing"><Num label="Spacing" value={setting('backdrop.spacing')} min={10} max={100000} set={(v) => put('backdrop.spacing', v)} /></Row>
      <Row label="Strength"><Seg label="Strength" value={strength < 0.35 ? 0.2 : strength > 0.65 ? 0.8 : 0.5} list={words([0.2, 'Low'], [0.5, 'Mid'], [0.8, 'High'])} set={(v) => put('backdrop.strength', v)} /></Row>
      <OnOff k="backdrop.snap" label="Snap to it" />
    </Section>
    <Section id={`s.scene.${flat}`} title="3D" short={{ plain: 'Plain sky', soft: 'Soft sky', colour: 'Own sky' }[sky]} open={!flat}>
      <Row label="Sky"><Choose k="scene.sky" label="Sky" list={words(['plain', 'Plain'], ['soft', 'Soft'], ['colour', 'Colour'])} /></Row>
      {sky === 'colour' && <Colours k="scene.skyColour" list={SKY} label="Sky colour" />}
      <Row label="Ground"><Choose k="scene.ground" label="Ground" list={words(['solid', 'Solid'], ['see-through', 'See-through'], ['off', 'Off'])} /></Row>
      {setting('scene.ground') !== 'off' && <Colours k="scene.groundColour" list={SOIL} label="Ground colour" />}
      <Row label="Ground level"><Num label="Ground level" value={setting('scene.groundLevel')} min={-100000} max={100000} set={(v) => put('scene.groundLevel', v)} /></Row>
      <OnOff k="scene.shadows" label="Shadows" />
    </Section>
  </>;
}
