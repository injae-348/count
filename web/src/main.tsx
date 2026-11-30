import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/base.css';
import './styles/clear.css';
import './styles/cinema.css';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
