import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

@Injectable()
export class RegistrationMailerService {
  private readonly logger = new Logger(RegistrationMailerService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendCode(email: string, code: string): Promise<void> {
    const host = this.configService.get<string>('SMTP_HOST');
    const portValue = this.configService.get<string>('SMTP_PORT');
    const user = this.configService.get<string>('SMTP_USER');
    const password = this.configService.get<string>('SMTP_PASS');
    const from = this.configService.get<string>('SMTP_FROM');
    const port = Number(portValue);
    const secure = this.configService.get<string>('SMTP_SECURE') === 'true' || port === 465;

    if (!host || !Number.isInteger(port) || port <= 0 || !user || !password || !from) {
      throw new ServiceUnavailableException('El servicio de correo no está configurado.');
    }

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass: password },
        connectionTimeout: 15_000,
        greetingTimeout: 10_000,
        socketTimeout: 30_000,
      });

      await transporter.sendMail({
        from,
        to: email,
        subject: 'Tu código de verificación - MantaCampus',
        text: `Tu código de verificación es ${code}. Es válido durante 10 minutos. Si no solicitaste crear una cuenta, ignora este correo.`,
        html: `<p>Tu código de verificación de MantaCampus es:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>Es válido durante 10 minutos. Si no solicitaste crear una cuenta, ignora este correo.</p>`,
      });
    } catch (error) {
      const details = error instanceof Error ? error.message : String(error);
      const code =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : undefined;
      this.logger.error(
        `No se pudo enviar el código de registro via ${host}:${port}${code ? ` (${code})` : ''}: ${details}`,
      );
      throw new ServiceUnavailableException('No se pudo enviar el correo de verificación. Inténtalo más tarde.');
    }
  }
}
