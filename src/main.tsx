import {StrictMode, lazy, type ComponentType} from 'react';
import {createRoot, hydrateRoot} from 'react-dom/client';
import App from './App.tsx';
import {findPublicPage, NOT_FOUND_PAGE} from './routes';
import './index.css';
import { reportWebVitals } from './lib/reportWebVitals';

// A failed analytics download must not interfere with rendering.
void reportWebVitals().catch(() => {});

const container = document.getElementById('root')!;
const loadUploader = () => import('./ZipUploader');
const LazyUploader = lazy(loadUploader);
const page = findPublicPage(window.location.pathname) ?? NOT_FOUND_PAGE;
const prerendered = container.dataset.prerendered === page.path;

function mount(Uploader: ComponentType) {
  const app = (
    <StrictMode>
      <App Uploader={Uploader} />
    </StrictMode>
  );
  if (prerendered) {
    hydrateRoot(container, app);
  } else {
    createRoot(container).render(app);
  }
}

// Direct homepage visits already have the uploader markup. Wait for its
// preloaded module before hydrating so Suspense cannot replace it mid-paint.
// Guide visits still load the uploader only when navigating to the homepage.
if (prerendered && page.path === '/') {
  void loadUploader().then(({default: Uploader}) => mount(Uploader), () => mount(LazyUploader));
} else {
  mount(LazyUploader);
}
