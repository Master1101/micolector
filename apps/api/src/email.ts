// Correos con Resend (https://resend.com). Sin RESEND_API_KEY no se manda nada y quien llama decide qué hacer.
// EMAIL_FROM: remitente de un dominio verificado en Resend, p. ej. "TCG Hits <avisos@tudominio.com>".
// Sin dominio propio Resend solo deja mandar desde onboarding@resend.dev a la misma cuenta de Resend.
import { BRAND } from "./brand.js";
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY);
export const siteUrl = () => (process.env.SITE_URL || "https://micolector.ogcmaster11.workers.dev").replace(/\/+$/, "");
const from = () => process.env.EMAIL_FROM || `${BRAND} <onboarding@resend.dev>`;

export interface Email { to: string; subject: string; html: string; text: string; replyTo?: string }

// Para pruebas: guarda lo que se habría mandado en vez de llamar a Resend.
export const outbox: Email[] = [];

export async function sendEmail(mail: Email): Promise<boolean> {
  if (process.env.NODE_ENV === "test") { outbox.push(mail); return true; }
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: from(), to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text,
      ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    console.error(`Resend respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return false;
  }
  return true;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plantilla sencilla: título, párrafos (HTML ya escapado), botón opcional y pie. */
export function layout(title: string, paragraphs: string[], button?: { label: string; url: string }) {
  const btn = button
    ? `<p style="margin:24px 0"><a href="${esc(button.url)}" style="background:#7c5cff;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">${esc(button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f4f4f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f">
<div style="max-width:520px;margin:0 auto;padding:24px 16px">
<div style="font-weight:700;font-size:18px;margin-bottom:16px">${BRAND}</div>
<div style="background:#fff;border-radius:12px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>
${paragraphs.map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 12px">${p}</p>`).join("\n")}
${btn}
</div>
<p style="font-size:12px;color:#86868b;margin-top:16px">Recibes este correo por tu cuenta en <a href="${siteUrl()}" style="color:#86868b">${BRAND}</a>. Si tienes dudas, responde desde <a href="${siteUrl()}/ayuda" style="color:#86868b">Ayuda</a>.</p>
</div></body></html>`;
}
