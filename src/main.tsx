import { createRoot } from 'react-dom/client';
import AppShell from './app/AppShell.tsx';
import './index.css';
import { bootstrapOffice } from './app/bootstrap';

bootstrapOffice();

createRoot(document.getElementById('root')!).render(<AppShell />);
