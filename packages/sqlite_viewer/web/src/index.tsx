import { render } from 'solid-js/web';
import { HashRouter, Route } from '@solidjs/router';
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query';

import './index.css';
import App from './app';
import TableView from './components/table_view';
import QueryEditor from './components/query_editor';

const queryClient = new QueryClient();

const root = document.getElementById('root');

if (import.meta.env.DEV && !(root instanceof HTMLElement)) {
  throw new Error(
    'Root element not found. Did you forget to add it to your index.html? Or maybe the id attribute got misspelled?',
  );
}

render(
  () => (
    <QueryClientProvider client={queryClient}>
      <HashRouter root={App}>
        <Route path="/" component={() => <div class="p-8 text-gray-500">Select a table to view data, or open the Query editor.</div>} />
        <Route path="/table/:name" component={TableView} />
        <Route path="/query" component={QueryEditor} />
      </HashRouter>
    </QueryClientProvider>
  ),
  root!,
);
