// health-mini: minimal generic health server (CommonJS, no deps)
const http = require('http');
const pkg = (() => { try { return require('./package.json'); } catch { return {}; } })();

/**
 * @typedef {{ name: string, check: (() => boolean|Promise<boolean>) }} HealthCheck
 */

/**
 * Run checks (sync or async) and build the health payload.
 * @param {HealthCheck[]} checks
 * @param {(results: Record<string, boolean>) => object} [extra]
 */
async function buildHealthBody(checks = [], extra) {
  const results = {};
  for (const { name, check } of checks) {
    try {
      const r = check();
      results[name] = typeof r?.then === 'function' ? await r : !!r;
    } catch {
      results[name] = false;
    }
  }
  const keys = Object.keys(results);
  const overallOk = keys.length === 0 ? true : keys.every(k => results[k] === true);
  const body = {
    status: overallOk ? 'ok' : 'degraded',
    service: process.env.APP_NAME || 'service',
    version: pkg.version || 'unknown',
    checks: results,
    ...(typeof extra === 'function' ? extra(results) : {}),
  };
  return { body, overallOk };
}

/**
 * Register a health route on an existing Express app.
 * This does NOT create a server or listen on a port.
 *
 * @param {object} opts
 * @param {import('express').Express} opts.app - existing Express instance
 * @param {HealthCheck[]} [opts.checks]
 * @param {(results: Record<string, boolean>) => object} [opts.extra]
 * @param {string} [opts.path] - override path, defaults to process.env.HEALTH_PATH || '/health'
 */
function registerHealthRoute({ app, checks = [], extra, path } = {}) {
  if (!app || typeof app.get !== 'function') {
    throw new Error('registerHealthRoute requires an Express app instance: { app }');
  }
  const HEALTH_PATH = path || process.env.HEALTH_PATH || '/health';
  app.get(HEALTH_PATH, async (_req, res) => {
    const { body, overallOk } = await buildHealthBody(checks, extra);
    res.status(overallOk ? 200 : 503).json(body);
  });
  return () => {}; // No-op stop/unregister (Express doesn't support easy route removal)
}

/**
 * Start a standalone HTTP health server (no Express required).
 * If an Express app is provided via opts.app, this will register the route instead.
 *
 * @param {object} opts
 * @param {HealthCheck[]} [opts.checks]
 * @param {(results: Record<string, boolean>) => object} [opts.extra]
 * @param {number} [opts.port] - override port, defaults to process.env.HEALTH_PORT || 3000
 * @param {string} [opts.path] - override path, defaults to process.env.HEALTH_PATH || '/health'
 * @param {import('express').Express} [opts.app] - existing Express instance; if provided, no server is created
 * @returns {() => Promise<void>} async stop() function
 */
function startHealthServer({ checks = [], extra, port, path, app } = {}) {
  // If an Express app is given, just register the route and return a no-op stopper
  if (app && typeof app.get === 'function') {
    registerHealthRoute({ app, checks, extra, path });
    return async () => {};
  }

  const APP_NAME    = process.env.APP_NAME || 'service';
  const HEALTH_PORT = Number(port ?? process.env.HEALTH_PORT ?? 3000);
  const HEALTH_PATH = path || process.env.HEALTH_PATH || '/health';

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'GET' || req.url.split('?')[0] !== HEALTH_PATH) {
      res.statusCode = 404;
      return res.end('not found');
    }
    const { body, overallOk } = await buildHealthBody(checks, extra);
    res.writeHead(overallOk ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });

  server.listen(HEALTH_PORT, '0.0.0.0', () => {
    console.log(`[health] ${APP_NAME} on :${HEALTH_PORT}${HEALTH_PATH}`);
  });

  const stop = () => new Promise(resolve => server.close(resolve));
  process.on('SIGTERM', async () => { await stop(); process.exit(0); });
  process.on('SIGINT',  async () => { await stop(); process.exit(0); });
  return stop;
}

// Simple module-scoped readiness helpers
let _ready = false;
function setReady(v = true) { _ready = !!v; }
function isReady() { return _ready; }

/** Convenience: wrap a boolean getter as a named check */
function makeFlagCheck(name, getter) {
  return { name, check: () => !!getter() };
}

module.exports = { startHealthServer, registerHealthRoute, setReady, isReady, makeFlagCheck };
