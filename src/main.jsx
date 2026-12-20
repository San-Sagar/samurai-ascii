import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);
createRoot(document.getElementById('root')).render(<App />);
