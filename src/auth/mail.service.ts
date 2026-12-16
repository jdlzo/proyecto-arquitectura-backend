import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: any = null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    // Soporta configuración SMTP genérica o Resend (SMTP).
    const host = (this.config.get<string>('SMTP_HOST') || 'smtp.resend.com').trim();
    const port = Number(this.config.get<string>('SMTP_PORT') || 465);
    const user = (this.config.get<string>('SMTP_USER') || 'resend').trim();
    const pass = (this.config.get<string>('SMTP_PASS') || this.config.get<string>('RESEND_API_KEY') || '').trim();
    const mailFrom = this.config.get<string>('MAIL_FROM')?.trim();

    // Resend usa "resend" como SMTP_USER (no es un email), así que no sirve como remitente.
    const userIsEmail = !!user && user.includes('@');
    this.from = mailFrom || (userIsEmail ? user : 'Manta Campus <onboarding@resend.dev>');

    if (host && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
      this.logger.log(`SMTP configurado (${host}:${port}, from: ${this.from})`);
    } else {
      this.logger.warn('SMTP no configurado. Define SMTP_PASS (o RESEND_API_KEY). Se omitirá el envío real de correos.');
    }
  }

  private async send(to: string, subject: string, text: string, html: string): Promise<void> {
    if (!this.transporter) {
      this.logger.log(`[DEV] Correo a ${to} | ${subject} | ${text}`);
      return;
    }
    await this.transporter.sendMail({ from: this.from, to, subject, text, html });
    this.logger.log(`Correo enviado a ${to}: ${subject}`);
  }

  async sendPasswordResetCode(to: string, code: string): Promise<void> {
    const subject = 'Código de recuperación de contraseña';
    const text = `Tu código de recuperación es: ${code}. Expira en 10 minutos. Si no solicitaste este código, ignora este mensaje.`;
    const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111">
        <h2>Recuperación de contraseña</h2>
        <p>Tu código de verificación es:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p>
        <p>Este código expira en <b>10 minutos</b>.</p>
        <p>Si no solicitaste este cambio, puedes ignorar este correo.</p>
      </div>
    `;
    await this.send(to, subject, text, html);
  }

  async sendRegistrationCode(to: string, code: string): Promise<void> {
    const subject = 'Código para confirmar tu registro';
    const text = `Tu código de registro es: ${code}. Expira en 10 minutos. Si no solicitaste este registro, ignora este mensaje.`;
    const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111">
        <h2>Confirma tu registro</h2>
        <p>Tu código de verificación es:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p>
        <p>Este código expira en <b>10 minutos</b>.</p>
        <p>Si no solicitaste crear esta cuenta, puedes ignorar este correo.</p>
      </div>
    `;
    await this.send(to, subject, text, html);
  }
}
