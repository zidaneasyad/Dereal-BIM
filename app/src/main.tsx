import { render } from 'preact';
import { createApp } from './app';
import { Screen, begin } from './ui/screen';
import './ui/tokens.css';
import './ui/app.css';

const app = await createApp();
if (import.meta.env.DEV) Object.assign(window, { app });
begin(app);
render(<Screen />, document.getElementById('app')!);
