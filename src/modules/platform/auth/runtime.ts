import "server-only";
import { after } from "next/server";
import { createTransport } from "nodemailer";
import { Pool } from "pg";
import { createAppDb } from "../../../db/database";
import { registrationFlag } from "../access";
import { createAuth } from "./auth";
import { loadRuntimeConfig } from "./config";

function initializeAuth() {
  const settings = loadRuntimeConfig(process.env);
  if (!settings) return null;

  const managed = new URL(settings.database).hostname.endsWith(".neon.tech");
  const pool = new Pool({
    connectionString: settings.database,
    max: managed ? 3 : 5,
    connectionTimeoutMillis: managed ? 8000 : 3000,
    // PgBouncer rejects statement_timeout in startup packets. Set it on the Neon role.
    ...(managed ? { idleTimeoutMillis: 5000, allowExitOnIdle: true } : { statement_timeout: 5000 }),
    query_timeout: 5000,
  });
  pool.on("error", () => console.error("NetLore lost an idle database connection."));

  const smtp = settings.smtp;
  const transport = smtp && createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: false,
    ignoreTLS: true,
    connectionTimeout: 3000,
    greetingTimeout: 3000,
    socketTimeout: 5000,
  });

  const sendLocalMail = smtp && transport ? async (email: string, subject: string, message: string) => {
    try {
      await transport.sendMail({ from: smtp.from, to: email, subject, text: message });
    } catch {
      console.error("NetLore could not deliver a message to the local inbox.");
    }
  } : undefined;

  const auth = createAuth(pool, {
    origin: settings.origin,
    secret: settings.secret,
    registrationOpen: settings.registrationOpen,
    background: (work) => after(async () => { await work; }),
    sendReset: sendLocalMail && (({ email, link }) => sendLocalMail(email, "Reset your NetLore password",
      `Open this local link within 15 minutes to set a new password:\n\n${link}`)),
    sendVerification: sendLocalMail && (({ email, code }) => sendLocalMail(email, "Verify your NetLore email",
      `Enter this code in your signed-in NetLore account within five minutes:\n\n${code}`)),
  });
  return {
    auth,
    pool,
    db: createAppDb(pool),
    origin: settings.origin,
    registrationOpen: settings.registrationOpen,
    recoveryEnabled: Boolean(smtp),
    verificationEnabled: Boolean(smtp),
    rateSecret: settings.secret,
  };
}

let runtime: ReturnType<typeof initializeAuth> | undefined;

export function getAuthRuntime() {
  if (runtime === undefined) runtime = initializeAuth();
  return runtime;
}

export async function localRegistrationOpen(settings: ReturnType<typeof getAuthRuntime>) {
  return Boolean(settings?.registrationOpen && await registrationFlag(settings.pool).catch(() => false));
}
