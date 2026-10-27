import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import {
  DEFAULT_PORT,
  DEFAULT_HOST,
  DEFAULT_SESSION_TTL_MS,
  DEFAULT_MAX_FILE_SIZE_BYTES,
  PUBLIC_MAX_FILE_SIZE_BYTES,
  DEFAULT_CLEANUP_INTERVAL_MS,
  DEFAULT_TUNNEL_IDLE_TIMEOUT_MS,
} from '../../shared/constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env file from project root if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1024).max(65535).default(DEFAULT_PORT),
  HOST: z.string().default(DEFAULT_HOST),
  LAN_IP_OVERRIDE: z.string().ip({ version: 'v4' }).optional(),
  STORAGE_DIR: z.string().default(path.resolve(process.cwd(), 'storage')),
  SESSION_TTL_MS: z.coerce.number().positive().default(DEFAULT_SESSION_TTL_MS),
  MAX_FILE_SIZE_BYTES: z.coerce.number().positive().default(DEFAULT_MAX_FILE_SIZE_BYTES),
  PUBLIC_MAX_FILE_SIZE_BYTES: z.coerce.number().positive().default(PUBLIC_MAX_FILE_SIZE_BYTES),
  CLEANUP_INTERVAL_MS: z.coerce.number().positive().default(DEFAULT_CLEANUP_INTERVAL_MS),
  TUNNEL_IDLE_TIMEOUT_MS: z.coerce.number().positive().default(DEFAULT_TUNNEL_IDLE_TIMEOUT_MS),
  USE_HTTPS: z.preprocess((val) => val === 'true' || val === true || val === '1', z.boolean()).default(false),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export type EnvConfig = z.infer<typeof EnvSchema>;

export const env: EnvConfig = EnvSchema.parse(process.env);
