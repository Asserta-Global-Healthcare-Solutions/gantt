import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Carga `.env` (ignorado por Git) si existe; las variables ya definidas en el entorno prevalecen.
const envFile = resolve(import.meta.dirname, '..', '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
