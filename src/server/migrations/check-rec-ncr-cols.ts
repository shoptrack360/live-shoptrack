import mysql from 'mysql2/promise';

async function run() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  const [cols] = await conn.execute('SHOW COLUMNS FROM rec_ncr_forms') as [Array<{Field: string}>, unknown];
  console.log('COLUMNS:', cols.map(c => c.Field).join(', '));
  await conn.end();
}
run().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
