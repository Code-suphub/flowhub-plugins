import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createApi } from './api';
import './styles.css';
import './phone-detail.css';
import { mountEditor } from './WidgetEditor';

if (document.body.dataset.surface === 'editor') {
  mountEditor(document.getElementById('app')!);
} else {
  const api = createApi(window);
  const root = createRoot(document.getElementById('root')!);
  root.render(<App api={api} />);
  api.start();
  window.addEventListener(
    'pagehide',
    () => {
      root.unmount();
      api.dispose();
    },
    { once: true },
  );
}
