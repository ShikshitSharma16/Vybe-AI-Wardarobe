import net from 'node:net';
import tls from 'node:tls';

const DEFAULT_SMTP_TIMEOUT_MS = 12_000;
const DEFAULT_RESET_URL = 'frontend://reset-password';

let customEmailTransport = null;

export const setEmailTransportForTests = (fn) => {
  customEmailTransport = typeof fn === 'function' ? fn : null;
};

export const resetEmailTransportForTests = () => {
  customEmailTransport = null;
};

const stripHeaderCrlf = (value) =>
  String(value || '').replace(/[\r\n]+/g, ' ').trim();

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const parseEmailAddress = (raw) => {
  const cleaned = stripHeaderCrlf(raw);
  const match = cleaned.match(/<([^<>]+)>/);
  return (match ? match[1] : cleaned).trim();
};

const validateTrustedResetBaseUrl = (raw) => {
  const candidate = String(raw || '').trim() || DEFAULT_RESET_URL;
  try {
    const parsed = new URL(candidate);
    const protocol = parsed.protocol.toLowerCase();
    if (
      protocol === 'https:' ||
      protocol === 'http:' ||
      protocol === 'frontend:' ||
      protocol === 'vybe:' ||
      protocol === 'exp:'
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
};

export const getEmailConfig = () => {
  const host = String(process.env.SMTP_HOST || '').trim();
  const portRaw = Number(process.env.SMTP_PORT);
  const port =
    Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535
      ? Math.round(portRaw)
      : 465;
  const secureEnv = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure =
    secureEnv === 'true' ? true : secureEnv === 'false' ? false : port === 465;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  const fromRaw = stripHeaderCrlf(process.env.SMTP_FROM || user);
  const fromAddress = parseEmailAddress(fromRaw);
  const fromHeader = fromRaw.includes('<')
    ? fromRaw
    : fromAddress
      ? `VYBE <${fromAddress}>`
      : '';
  const resetBaseUrl = validateTrustedResetBaseUrl(
    process.env.FRONTEND_RESET_URL || process.env.APP_RESET_URL
  );

  const smtpConfigured = Boolean(
    host && user && pass && fromAddress && resetBaseUrl
  );

  return {
    host,
    port,
    secure,
    user,
    pass,
    fromAddress,
    fromHeader,
    resetBaseUrl,
    configured: smtpConfigured || Boolean(customEmailTransport),
  };
};

export const buildPasswordResetUrl = (rawToken) => {
  const cfg = getEmailConfig();
  if (!cfg.resetBaseUrl) {
    throw new Error('FRONTEND_RESET_URL is invalid.');
  }
  const url = new URL(cfg.resetBaseUrl);
  url.searchParams.set('token', String(rawToken || ''));
  return url.toString();
};

export const buildPasswordResetEmail = ({
  name = '',
  resetUrl,
  rawToken = '',
  expiresMinutes = 15,
}) => {
  const safeName = stripHeaderCrlf(name) || 'there';
  const safeUrl = stripHeaderCrlf(resetUrl);
  const safeToken = stripHeaderCrlf(rawToken);
  const subject = 'Reset your VYBE password';

  const text = [
    `Hi ${safeName},`,
    '',
    'We received a request to reset the password for your VYBE account.',
    '',
    `Reset your password using this link (expires in ${expiresMinutes} minutes):`,
    safeUrl,
    '',
    safeToken ? `If you are using the mobile app directly, you can also paste this reset code:\n${safeToken}\n` : '',
    'If you did not request a password reset, you can safely ignore this email. Your password and wardrobe remain unchanged.',
    '',
    '— VYBE Smart Wardrobe',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F6F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111214;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background-color:#111214;padding:24px 28px;text-align:center;">
                <span style="font-size:22px;font-weight:700;letter-spacing:4px;color:#FFFFFF;">VYBE</span>
                <div style="font-size:11px;letter-spacing:1.8px;color:#CBD5E1;margin-top:4px;">SMART WARDROBE</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:22px;font-weight:600;color:#111214;">Reset your password</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#374151;">
                  Hi ${escapeHtml(safeName)}, we received a request to reset the password for your VYBE account.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                  <tr>
                    <td style="background-color:#111214;border-radius:999px;">
                      <a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:12px 28px;font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;">
                        Reset Password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4B5563;">
                  This link expires in <strong>${expiresMinutes} minutes</strong> and can only be used once.
                </p>
                ${
                  safeToken
                    ? `<div style="margin:18px 0;padding:12px 14px;background-color:#F6F7F9;border:1px solid #E5E7EB;border-radius:10px;">
                         <div style="font-size:11px;font-weight:600;letter-spacing:0.6px;color:#6B7280;text-transform:uppercase;margin-bottom:4px;">App Reset Code</div>
                         <code style="font-size:12px;color:#111214;word-break:break-all;">${escapeHtml(safeToken)}</code>
                       </div>`
                    : ''
                }
                <p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#6B7280;">
                  If you did not request this, you can safely ignore this email. Your password, account, and wardrobe will remain unchanged.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background-color:#F9FAFB;border-top:1px solid #E5E7EB;font-size:12px;color:#6B7280;text-align:center;">
                VYBE — Personalised Fashion &amp; Wardrobe Management
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
};

const createSmtpReader = (socket, timeoutMs) => {
  let buffer = '';
  let closed = false;
  let pending = null;

  const failPending = (err) => {
    if (pending) {
      const { reject, timer } = pending;
      clearTimeout(timer);
      pending = null;
      reject(err);
    }
  };

  const tryParseResponse = () => {
    if (!pending) return;
    const lines = buffer.split(/\r?\n/);
    if (lines.length < 2) return;
    const collected = [];
    let consumed = 0;
    for (let i = 0; i < lines.length - 1; i += 1) {
      const line = lines[i];
      collected.push(line);
      consumed += line.length + (buffer[consumed + line.length] === '\r' ? 2 : 1);
      // RFC 5321 final reply line has a space (or end) after the 3-digit status code
      if (/^\d{3}( |$)/.test(line)) {
        buffer = buffer.slice(consumed);
        const code = Number(line.slice(0, 3));
        const { resolve, timer } = pending;
        clearTimeout(timer);
        pending = null;
        resolve({ code, lines: collected });
        return;
      }
    }
  };

  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    tryParseResponse();
  });
  socket.on('error', (err) => failPending(err));
  socket.on('close', () => {
    closed = true;
    failPending(new Error('SMTP connection closed unexpectedly.'));
  });

  const read = () =>
    new Promise((resolve, reject) => {
      if (closed) {
        reject(new Error('SMTP connection is closed.'));
        return;
      }
      const timer = setTimeout(() => {
        pending = null;
        reject(new Error('SMTP response timed out.'));
      }, timeoutMs);
      pending = { resolve, reject, timer };
      tryParseResponse();
    });

  return { read, resetListeners: () => socket.removeAllListeners('data') };
};

const expectCode = (resp, allowedCodes, step) => {
  if (!allowedCodes.includes(resp.code)) {
    const err = new Error(`SMTP ${step} failed with code ${resp.code}.`);
    err.code = 'SMTP_PROTOCOL_ERROR';
    err.smtpCode = resp.code;
    throw err;
  }
  return resp;
};

const dotStuff = (input) =>
  String(input || '')
    .replace(/\r?\n/g, '\r\n')
    .replace(/^\./gm, '..');

const sendSmtpEmail = async ({
  host,
  port,
  secure,
  user,
  pass,
  fromHeader,
  fromAddress,
  to,
  subject,
  text,
  html,
  timeoutMs = DEFAULT_SMTP_TIMEOUT_MS,
}) => {
  const safeTo = parseEmailAddress(to);
  const safeFromAddr = parseEmailAddress(fromAddress);
  const safeSubject = stripHeaderCrlf(subject);
  if (!safeTo || !safeFromAddr) {
    throw new Error('Invalid SMTP envelope address.');
  }

  let socket = secure
    ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
    : net.connect({ host, port });

  socket.setTimeout(timeoutMs);
  await new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    socket.once('error', onError);
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      socket.removeListener('error', onError);
      resolve();
    });
  });

  try {
    let reader = createSmtpReader(socket, timeoutMs);
    const send = (line) => socket.write(`${line}\r\n`);

    expectCode(await reader.read(), [220], 'greeting');
    send('EHLO vybe.local');
    let ehloResp = expectCode(await reader.read(), [250], 'EHLO');

    if (!secure) {
      const supportsStartTls = ehloResp.lines.some((l) =>
        /STARTTLS/i.test(l)
      );
      if (supportsStartTls) {
        send('STARTTLS');
        expectCode(await reader.read(), [220], 'STARTTLS');
        reader.resetListeners();
        socket.removeAllListeners('error');
        socket.removeAllListeners('close');

        socket = tls.connect({
          socket,
          servername: host,
          rejectUnauthorized: true,
        });
        await new Promise((resolve, reject) => {
          socket.once('error', reject);
          socket.once('secureConnect', resolve);
        });
        reader = createSmtpReader(socket, timeoutMs);
        send('EHLO vybe.local');
        ehloResp = expectCode(await reader.read(), [250], 'EHLO after STARTTLS');
      }
    }

    send('AUTH LOGIN');
    expectCode(await reader.read(), [334], 'AUTH LOGIN');
    send(Buffer.from(user, 'utf8').toString('base64'));
    expectCode(await reader.read(), [334], 'AUTH username');
    send(Buffer.from(pass, 'utf8').toString('base64'));
    expectCode(await reader.read(), [235], 'AUTH password');

    send(`MAIL FROM:<${safeFromAddr}>`);
    expectCode(await reader.read(), [250], 'MAIL FROM');
    send(`RCPT TO:<${safeTo}>`);
    expectCode(await reader.read(), [250, 251], 'RCPT TO');
    send('DATA');
    expectCode(await reader.read(), [354], 'DATA');

    const boundary = `vybe_${Date.now().toString(36)}`;
    const mimeMessage = [
      `From: ${stripHeaderCrlf(fromHeader)}`,
      `To: <${safeTo}>`,
      `Subject: ${safeSubject}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="utf-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      dotStuff(text),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset="utf-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      dotStuff(html),
      '',
      `--${boundary}--`,
      '.',
    ].join('\r\n');

    socket.write(`${mimeMessage}\r\n`);
    expectCode(await reader.read(), [250], 'message body');

    send('QUIT');
    await reader.read().catch(() => {});
  } finally {
    socket.destroy();
  }
};

export const sendPasswordResetEmail = async ({
  to,
  name = '',
  rawToken,
  expiresMinutes = 15,
}) => {
  const cfg = getEmailConfig();
  if (!cfg.configured) {
    const err = new Error('Email delivery service is not configured on the server.');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const resetUrl = buildPasswordResetUrl(rawToken);
  const { subject, text, html } = buildPasswordResetEmail({
    name,
    resetUrl,
    rawToken,
    expiresMinutes,
  });

  if (customEmailTransport) {
    await customEmailTransport({
      to: parseEmailAddress(to),
      from: cfg.fromHeader,
      subject,
      text,
      html,
      resetUrl,
      rawToken,
    });
    return { delivered: true };
  }

  await sendSmtpEmail({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    user: cfg.user,
    pass: cfg.pass,
    fromHeader: cfg.fromHeader,
    fromAddress: cfg.fromAddress,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true };
};
