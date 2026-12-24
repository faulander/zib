import { dev } from '$app/environment';
import { authorize, harden } from '$lib/server/security';
import type { Handle, HandleServerError } from '@sveltejs/kit';
import { startScheduler, initialRefresh } from '$lib/server/scheduler';
import { getSetting } from '$lib/server/settings';

// Start the scheduler when the server starts
let schedulerStarted = false;

export const handle: Handle = async ({ event, resolve }) => {
  const blocked = await authorize(event, dev);
  if (blocked) return harden(blocked);
  // Start scheduler on first request (ensures DB is initialized)
  if (!schedulerStarted) {
    schedulerStarted = true;
    startScheduler();
    // Run initial refresh after a short delay
    setTimeout(() => initialRefresh(), 5000);
  }
  // Request timing
  const start = performance.now();

  // Inject the color theme into <html data-theme> so the first paint is themed
  const response = await resolve(event, {
    transformPageChunk: ({ html }) => html.replace('%zib.theme%', getSetting('theme'))
  });

  // Log request (disable in production if too verbose)
  const duration = (performance.now() - start).toFixed(2);
  console.log(`${event.request.method} ${event.url.pathname} - ${response.status} (${duration}ms)`);

  return harden(response);
};

export const handleError: HandleServerError = async ({ event, status }) => {
  // Log error details (integrate with error tracking service in production)
  console.error('Server error:', {
    status,
    route: event.route.id
  });

  // Return user-friendly error
  return {
    message: status === 404 ? 'Page not found' : 'An unexpected error occurred'
  };
};
