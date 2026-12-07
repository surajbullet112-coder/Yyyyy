import { createRequire } from 'node:module';

const nodeRequire = typeof import.meta?.url === 'string' ? createRequire(import.meta.url) : null;

function getNetOrTls(secure: boolean): any | null {
  try {
    const modName = secure ? 'node:tls' : 'node:net';
    const getter = (process as any)?.getBuiltinModule;
    if (typeof getter === 'function') return getter(modName);
    if (nodeRequire) return nodeRequire(modName);
    return null;
  } catch {
    return null;
  }
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export function getSmtpConfig(): SmtpConfig | null {
  const host = process.env['SMTP_HOST']?.trim();
  const user = process.env['SMTP_USER']?.trim();
  const pass = process.env['SMTP_PASS']?.trim();
  if (!host || !user || !pass) return null;
  const port = Number(process.env['SMTP_PORT']?.trim() || 465);
  const secure = process.env['SMTP_SECURE'] !== undefined
    ? process.env['SMTP_SECURE'].trim().toLowerCase() === 'true'
    : port === 465;
  const from = process.env['SMTP_FROM']?.trim() || user;
  return { host, port, secure, user, pass, from };
}

function sanitizeHeaderField(val: string): string {
  return String(val || '').replace(/[\r\n]+/g, ' ').trim();
}

async function sendSmtpRaw(config: SmtpConfig, to: string, subject: string, text: string): Promise<void> {
  const mod = getNetOrTls(config.secure);
  if (!mod) throw new Error('Node socket module unavailable');

  await new Promise<void>((resolve, reject) => {
    const socket = config.secure
      ? mod.connect({ host: config.host, port: config.port, servername: config.host })
      : mod.createConnection({ host: config.host, port: config.port });

    let buffer = '';
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      if (err) reject(err);
      else resolve();
    };

    socket.setTimeout(10_000, () => finish(new Error('SMTP connection timed out')));
    socket.on('error', (err: Error) => finish(err));

    const waitForReply = (): Promise<{ code: number; line: string }> =>
      new Promise((res, rej) => {
        const onData = (chunk: Buffer) => {
          buffer += chunk.toString('utf-8');
          const lines = buffer.split('\r\n');
          // Complete multi-line SMTP responses end with "XYZ <text>\r\n" (space after 3 digits)
          for (let i = 0; i < lines.length - 1; i++) {
            const ln = lines[i]!;
            if (/^\d{3} /.test(ln)) {
              buffer = lines.slice(i + 1).join('\r\n');
              cleanup();
              res({ code: Number(ln.slice(0, 3)), line: ln });
              return;
            }
          }
        };
        const onErr = (e: Error) => {
          cleanup();
          rej(e);
        };
        const cleanup = () => {
          socket.off('data', onData);
          socket.off('error', onErr);
        };
        socket.on('data', onData);
        socket.on('error', onErr);
      });

    const cmd = async (line: string, expectedCodes: number[]) => {
      socket.write(`${line}\r\n`);
      const reply = await waitForReply();
      if (!expectedCodes.includes(reply.code)) {
        throw new Error(`SMTP error for "${line.split(' ')[0]}": ${reply.line}`);
      }
    };

    (async () => {
      const greeting = await waitForReply();
      if (greeting.code !== 220) throw new Error(`SMTP greeting failed: ${greeting.line}`);
      await cmd(`EHLO mastibase.local`, [250]);
      await cmd(`AUTH LOGIN`, [334]);
      await cmd(Buffer.from(config.user, 'utf-8').toString('base64'), [334]);
      await cmd(Buffer.from(config.pass, 'utf-8').toString('base64'), [235]);
      await cmd(`MAIL FROM:<${sanitizeHeaderField(config.from)}>`, [250]);
      await cmd(`RCPT TO:<${sanitizeHeaderField(to)}>`, [250, 251]);
      await cmd(`DATA`, [354]);
      const msg = [
        `From: MastiBase <${sanitizeHeaderField(config.from)}>`,
        `To: <${sanitizeHeaderField(to)}>`,
        `Subject: ${sanitizeHeaderField(subject)}`,
        `Content-Type: text/plain; charset=utf-8`,
        ``,
        text.replace(/\r?\n\./g, '\r\n..'),
        `.`,
      ].join('\r\n');
      await cmd(msg, [250]);
      await cmd(`QUIT`, [221]).catch(() => {});
      finish();
    })().catch((err) => finish(err instanceof Error ? err : new Error(String(err))));
  });
}

export async function deliverOtpMessage(params: {
  recipient: string;
  channel: 'email' | 'phone';
  purpose: string;
  code: string;
  expiresInSeconds: number;
}): Promise<{ delivered: boolean; transport: 'smtp' | 'local-offline-log' }> {
  const mins = Math.max(1, Math.round(params.expiresInSeconds / 60));
  if (params.channel === 'email') {
    const smtp = getSmtpConfig();
    if (smtp) {
      await sendSmtpRaw(
        smtp,
        params.recipient,
        `MastiBase Verification Code (${params.purpose})`,
        `Your MastiBase verification OTP code is: ${params.code}\n\nThis code expires in ${mins} minutes. Do not share it with anyone.`
      );
      return { delivered: true, transport: 'smtp' };
    }
  }

  // Offline / Self-Hosted Local mode without external SMTP: never throw, never expose OTP in HTTP responses
  if (process.env['VITEST'] !== 'true') {
    console.info(
      `[MastiBase Auth] Offline ${params.channel} OTP issued for ${params.recipient} (${params.purpose}, expires in ${mins}m). Configure SMTP_* in .env for email delivery.`
    );
  }
  return { delivered: false, transport: 'local-offline-log' };
}
