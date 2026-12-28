import { render } from 'preact';
import { createApp } from './app';
import { Screen, begin } from './ui/screen';
import './ui/tokens.css';
import './ui/app.css';

begin(await createApp());
render(<Screen />, document.getElementById('app')!);
