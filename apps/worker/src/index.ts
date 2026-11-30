import pino from 'pino';

// Stub de AP-007: proceso separado (ADR-010). pg-boss y los jobs llegan con AP-031.
const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
logger.info({ component: 'worker' }, 'worker iniciado (sin jobs)');

const heartbeat = setInterval(() => logger.debug({ component: 'worker' }, 'latido'), 30_000);

function shutdown(signal: string): void {
  logger.info({ component: 'worker', signal }, 'worker detenido');
  clearInterval(heartbeat);
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
