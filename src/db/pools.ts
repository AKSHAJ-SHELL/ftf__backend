import pg from "pg";

const VALID_ROLES = new Set(["anon", "authenticated"]);

export type JwtContext = {
  sub?: string;
  email?: string;
  role?: "anon" | "authenticated";
};

export type UserPool = {
  pool: pg.Pool;
  withUser: <T>(jwt: JwtContext, fn: (client: pg.PoolClient) => Promise<T>) => Promise<T>;
  ping: () => Promise<void>;
};

export type ServicePool = {
  pool: pg.Pool;
  withTx: <T>(fn: (client: pg.PoolClient) => Promise<T>) => Promise<T>;
  ping: () => Promise<void>;
};

export function createUserPool(dsn: string, max: number): UserPool {
  const pool = new pg.Pool({ connectionString: dsn, max });
  return {
    pool,
    ping: () => pool.query("SELECT 1").then(() => undefined),
    async withUser<T>(jwt: JwtContext, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
      const role = jwt.role ?? "anon";
      if (!VALID_ROLES.has(role)) {
        throw new Error(`invalid db role: ${role}`);
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Role is whitelisted; identifiers cannot be parameterized in SET ROLE.
        await client.query(`SET LOCAL ROLE "${role}"`);
        const claims: Record<string, string> = { role };
        if (jwt.sub) claims.sub = jwt.sub;
        if (jwt.email) claims.email = jwt.email;
        await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
          JSON.stringify(claims),
        ]);
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export function createServicePool(dsn: string, max: number): ServicePool {
  const pool = new pg.Pool({ connectionString: dsn, max });
  return {
    pool,
    ping: () => pool.query("SELECT 1").then(() => undefined),
    async withTx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
