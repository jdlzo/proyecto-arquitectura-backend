import {
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type AuthUser } from '@supabase/supabase-js';

@Injectable()
export class SupabaseEmailAuthService {
  private readonly logger = new Logger(SupabaseEmailAuthService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendCode(email: string, fullName: string): Promise<void> {
    try {
      const { error } = await this.createClient().auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          data: { full_name: fullName },
        },
      });

      if (!error) return;

      this.logger.error(
        `Supabase Auth no pudo enviar el código (${error.status ?? 'sin estado'}): ${error.message}`,
      );
      if (error.status === 429) {
        throw new HttpException('Espera un momento antes de solicitar otro código.', HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new ServiceUnavailableException('No se pudo enviar el código de verificación.');
    } catch (error) {
      if (error instanceof HttpException) throw error;
      const details = error instanceof Error ? error.message : String(error);
      this.logger.error(`No se pudo solicitar el código a Supabase Auth: ${details}`);
      throw new ServiceUnavailableException('No se pudo enviar el código de verificación.');
    }
  }

  async verifyCode(email: string, code: string): Promise<AuthUser> {
    try {
      const { data, error } = await this.createClient().auth.verifyOtp({
        email,
        token: code,
        type: 'email',
      });

      if (error) {
        this.logger.warn(
          `Supabase Auth rechazó el código (${error.status ?? 'sin estado'}): ${error.message}`,
        );
        if (error.status === 429) {
          throw new HttpException(
            'Demasiados intentos. Espera antes de volver a intentar.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        if (error.status === 400) {
          throw new UnauthorizedException('El código es incorrecto o ha expirado.');
        }
        throw new ServiceUnavailableException('No se pudo verificar el código.');
      }
      if (!data.user) {
        throw new UnauthorizedException('El código es incorrecto o ha expirado.');
      }

      return data.user;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      const details = error instanceof Error ? error.message : String(error);
      this.logger.error(`No se pudo verificar el código con Supabase Auth: ${details}`);
      throw new ServiceUnavailableException('No se pudo verificar el código.');
    }
  }

  private createClient() {
    const url = this.configService.get<string>('SUPABASE_URL');
    const key = this.configService.get<string>('SUPABASE_KEY');
    if (!url || !key) {
      this.logger.error('Faltan SUPABASE_URL o SUPABASE_KEY.');
      throw new InternalServerErrorException('Supabase Auth no está configurado.');
    }

    return createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
  }
}
