import { IntlProvider } from '@/components/shell/IntlProvider';
import { NotFound } from '@/components/shell/NotFound';

// Next renders this page into every route's tree, so it must not read the request (cookies), or
// every page becomes a server render per visit. Its language is picked in the browser.
export default function NotFoundPage() {
  return (
    <IntlProvider>
      <NotFound />
    </IntlProvider>
  );
}
