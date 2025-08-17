// health-mini: minimal generic health server (CommonJS, no deps)
const http = require('http');
const pkg = (() => { try { return require('./package.json'); } catch { return {}; } })();

/**
 * @typedef {{ name: string, check: (() => boolean|Promise<boolean>) }} HealthCheck
 */

/**
 * Start a health server that evaluates named checks.
 * Returns an async stop() function.
 *
 * Env:
 *  - APP_NAME
 *  - HEALTH_PORT
 *  - HEALTH_PATH
 */
function startHealthServer({ checks = [], extra } = {}) {
  const APP_NAME    = process.env.APP_NAME || 'service';
  const HEALTH_PORT = Number(process.env.HEALTH_PORT || 3000);
  const HEALTH_PATH = process.env.HEALTH_PATH || '/health';

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'GET' || req.url.split('?')[0] !== HEALTH_PATH) {
      res.statusCode = 404;
      return res.end('not found');
    }

    // Run checks (sync or async)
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
      service: APP_NAME,
      version: pkg.version || 'unknown',
      checks: results,
      ...(typeof extra === 'function' ? extra(results) : {}),
    };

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

module.exports = { startHealthServer, setReady, isReady, makeFlagCheck };
