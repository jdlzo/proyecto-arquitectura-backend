import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { DataSource, EntityManager, MoreThan, QueryFailedError } from 'typeorm';
import { Role, UserEntity } from '../users/entities/users.entity.js';
import { ForgotPasswordDto, ResetPasswordDto, VerifyResetCodeDto } from './dto/password-reset.dto.js';
import { RequestRegistrationCodeDto, VerifyRegistrationCodeDto } from './dto/registration.dto.js';
import { MailService } from './mail.service.js';
import { PasswordResetCodeEntity } from './password-reset.entity.js';
import { SupabaseEmailAuthService } from './supabase-email-auth.service.js';

const CODE_TTL_MS = 10 * 60 * 1000;

type PublicRegisteredUser = Pick<UserEntity, 'id' | 'email' | 'fullName' | 'role'>;

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    private readonly dataSource: DataSource,
    private readonly supabaseEmailAuth: SupabaseEmailAuthService,
    private readonly mail: MailService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS public.password_reset_codes (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        email TEXT NOT NULL,
        code TEXT NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        used BOOLEAN NOT NULL DEFAULT FALSE,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
      );
      CREATE INDEX IF NOT EXISTS idx_password_reset_codes_email
        ON public.password_reset_codes (email);
    `);
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private generateCode(): string {
    return String(randomInt(100_000, 1_000_000));
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const message = 'Si el correo está registrado, recibirás un código de verificación.';
    const email = this.normalizeEmail(dto.email);
    const user = await this.dataSource.getRepository(UserEntity).findOne({ where: { email } });
    if (!user) return { message };

    const repository = this.dataSource.getRepository(PasswordResetCodeEntity);
    const code = this.generateCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_MS);
    await repository.update({ email, used: false }, { used: true });
    await repository.save(repository.create({ email, code, expiresAt, used: false }));
    await this.mail.sendPasswordResetCode(email, code);
    return { message };
  }

  async verifyResetCode(dto: VerifyResetCodeDto): Promise<{ valid: boolean; message: string }> {
    const row = await this.dataSource.getRepository(PasswordResetCodeEntity).findOne({
      where: {
        email: this.normalizeEmail(dto.email),
        code: dto.code.trim(),
        used: false,
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });
    if (!row) throw new BadRequestException('El código es inválido o ha expirado.');
    return { valid: true, message: 'Código válido.' };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const email = this.normalizeEmail(dto.email);
    const repository = this.dataSource.getRepository(PasswordResetCodeEntity);
    const row = await repository.findOne({
      where: {
        email,
        code: dto.code.trim(),
        used: false,
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });
    if (!row) throw new BadRequestException('El código es inválido o ha expirado.');

    const users = this.dataSource.getRepository(UserEntity);
    const user = await users.findOne({ where: { email } });
    if (!user) throw new NotFoundException('Usuario no encontrado.');

    user.passwordHash = Buffer.from(dto.newPassword, 'latin1').toString('base64');
    await users.save(user);
    await repository.update({ email, used: false }, { used: true });
    return { message: 'Contraseña actualizada correctamente.' };
  }

  async requestRegistrationCode(dto: RequestRegistrationCodeDto) {
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.fullName.trim();

    await this.assertAccountAvailable(this.dataSource.manager, email, fullName);
    await this.supabaseEmailAuth.sendCode(email, fullName);

    return { message: 'Código enviado. Revisa tu correo.' };
  }

  async verifyRegistrationCode(dto: VerifyRegistrationCodeDto): Promise<{
    message: string;
    user: PublicRegisteredUser;
  }> {
    const email = dto.email.trim().toLowerCase();
    const authUser = await this.supabaseEmailAuth.verifyCode(email, dto.code.trim());
    const fullName = authUser.user_metadata.full_name;
    if (typeof fullName !== 'string' || !fullName.trim()) {
      throw new BadRequestException('No se encontró el nombre asociado al registro. Solicita otro código.');
    }

    try {
      const result = await this.dataSource.transaction(async (manager) => {
        await this.assertAccountAvailable(manager, email, fullName);

        const userRepository = manager.getRepository(UserEntity);
        const user = await userRepository.save(
          userRepository.create({
            id: authUser.id,
            email,
            fullName: fullName.trim(),
            passwordHash: Buffer.from(dto.password, 'latin1').toString('base64'),
            role: Role.STUDENT,
            isActive: true,
          }),
        );

        return user;
      });
      return { message: 'Cuenta creada correctamente.', user: this.toPublicUser(result) };
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError?.code === '23505') {
        throw new ConflictException('El correo ya está registrado.');
      }
      throw error;
    }
  }

  private async assertAccountAvailable(
    manager: EntityManager,
    email: string,
    fullName: string,
  ): Promise<void> {
    const users = manager.getRepository(UserEntity);
    const [existingEmail, existingName] = await Promise.all([
      users
        .createQueryBuilder('user')
        .where('LOWER(user.email) = :email', { email })
        .getOne(),
      users
        .createQueryBuilder('user')
        .where('LOWER(user.fullName) = :fullName', { fullName: fullName.toLowerCase() })
        .getOne(),
    ]);

    if (existingEmail) throw new ConflictException('Este correo ya está registrado.');
    if (existingName) throw new ConflictException('Este nombre de usuario ya está registrado.');
  }

  private toPublicUser(user: UserEntity): PublicRegisteredUser {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    };
  }
}
