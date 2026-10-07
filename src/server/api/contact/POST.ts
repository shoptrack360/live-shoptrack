import type { Request, Response } from 'express';
import { sendEmail } from '../../email.js';

const CONTACT_RECIPIENT = 'admin@shoptracksoft.com';

export default async function handler(req: Request, res: Response) {
  const { name, email, message } = req.body as {
    name?: string;
    email?: string;
    message?: string;
  };

  if (!name?.trim() || !email?.trim() || !message?.trim()) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  // Basic email format check
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Invalid email address.' });
  }

  try {
    await sendEmail({
      fromName: 'ShopTrack 360 Contact Form',
      to: CONTACT_RECIPIENT,
      replyTo: email.trim(),
      subject: `Contact form submission from ${name.trim()}`,
      text: `Name: ${name.trim()}\nEmail: ${email.trim()}\n\nMessage:\n${message.trim()}`,
      html: `
        <div style="font-family: monospace; font-size: 13px; color: #111;">
          <p><strong>Name:</strong> ${escHtml(name.trim())}</p>
          <p><strong>Email:</strong> ${escHtml(email.trim())}</p>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 12px 0;" />
          <p><strong>Message:</strong></p>
          <p style="white-space: pre-wrap;">${escHtml(message.trim())}</p>
        </div>
      `,
    });

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('contact.send.failed', err);
    return res.status(500).json({ error: 'Failed to send message — please try again.' });
  }
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
