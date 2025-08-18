# health-mini

Tiny dependency-free HTTP health server with pluggable checks.

## Install
```bash
npm i health-mini
# or use directly from GitHub once you push:
# npm i HanavePtyLtd/health-mini
```

## Usage
```js
const db = require('./src/database/db');
const { startHealthServer, setReady, isReady, makeFlagCheck } = require('health-mini');

// flip readiness when your app is ready
setReady(true);

// start the health server with named checks
startHealthServer({
  checks: [
    makeFlagCheck('appReady', isReady),
    { name: 'dbReady', check: () => db.isReady() },
  ],
  extra: (checks) => ({ readyCount: Object.values(checks).filter(Boolean).length })
});
```

### Environment
- `APP_NAME` (default: `service`)
- `HEALTH_PORT` (default: `3000`)
- `HEALTH_PATH` (default: `/health`)

## Response
```json
{
  "status": "ok",
  "service": "auditbot",
  "version": "1.0.0",
  "checks": { "appReady": true, "dbReady": true },
  "readyCount": 2
}
```

## License
MIT
