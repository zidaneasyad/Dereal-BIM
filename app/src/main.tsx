import { render } from 'preact';
import { createApp } from './app';
import { Screen, begin } from './ui/screen';
import { wear } from './themes/now';
import './ui/tokens.css';
import './ui/app.css';

const app = await createApp();
if (import.meta.env.DEV) Object.assign(window, { app });
begin(app);
// Never a flash of another look.
await wear(app.session.settings.get('theme'));
render(<Screen />, document.getElementById('app')!);
