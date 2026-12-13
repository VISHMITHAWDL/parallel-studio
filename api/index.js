import app from '../backend/app.js';
export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.searchParams.get('__studio_path');
  url.searchParams.delete('__studio_path');
  if (path !== null) {
    url.pathname = '/api/' + path.replace(/^\/+/, '');
  }
  req.url = url.pathname + url.search;
  await app.ready();
  app.server.emit('request', req, res);
}
