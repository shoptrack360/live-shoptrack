/**
 * GCP-compatible database configuration loader.
 * Reads DB credentials from environment variables instead of /local/config.json.
 * Used when NOMAD_TASK_DIR is not set (i.e. running on Cloud Run).
 */

export interface DatabaseCredentials {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export function getDatabaseCredentials(): DatabaseCredentials {
  const host = process.env.DB_HOST;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME;
  const port = parseInt(process.env.DB_PORT ?? '3306', 10);

  if (!host || !user || !password || !database) {
    throw new Error(
      'Missing required DB environment variables: DB_HOST, DB_USER, DB_PASSWORD, DB_NAME'
    );
  }

  return { host, port, user, password, database };
}
