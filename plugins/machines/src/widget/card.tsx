import '../../ui/widget/card.css';
import { createRoot } from 'react-dom/client';
import { Card } from './CardContent';
import type { FlowHubWidgetApi } from './types';

const root = document.querySelector('#widget-root');
const bridge = (window as Window & { FlowHubWidget: FlowHubWidgetApi }).FlowHubWidget;
if (root) {
  const app = createRoot(root);
  bridge.onInit((context) => app.render(<Card context={context} />));
}
