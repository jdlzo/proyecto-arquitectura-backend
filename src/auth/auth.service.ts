import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { Role, UserEntity } from '../users/entities/users.entity.js';
import { PasswordResetCodeEntity } from './password-reset.entity.js';
import { RegistrationCodeEntity } from './registration-code.entity.js';
import { MailService } from './mail.service.js';
import { ForgotPasswordDto, ResetPasswordDto, VerifyResetCodeDto } from './dto/password-reset.dto.js';
import { RequestRegistrationCodeDto, VerifyRegistrationDto } from './dto/registration.dto.js';
import { assertCleanText } from '../common/moderation/profanity.filter.js';

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    @InjectRepository(UserEntity)
    private readonly usersRepo: Repository<UserEntity>,
    @InjectRepository(PasswordResetCodeEntity)
    private readonly resetRepo: Repository<PasswordResetCodeEntity>,
    @InjectRepository(RegistrationCodeEntity)
    private readonly regRepo: Repository<RegistrationCodeEntity>,
    private readonly mail: MailService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.resetRepo.query(`
      CREATE TABLE IF NOT EXISTS public.password_reset_codes (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        email TEXT NOT NULL,
        code TEXT NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        used BOOLEAN NOT NULL DEFAULT FALSE,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
      );
      CREATE INDEX IF NOT EXISTS idx_password_reset_codes_email ON public.password_reset_codes (email);

      CREATE TABLE IF NOT EXISTS public.registration_codes (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        email TEXT NOT NULL,
        code TEXT NOT NULL,
        "fullName" TEXT NOT NULL,
        "passwordHash" TEXT NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        used BOOLEAN NOT NULL DEFAULT FALSE,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
      );
      CREATE INDEX IF NOT EXISTS idx_registration_codes_email ON public.registration_codes (email);
    `);
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private generateCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const email = this.normalizeEmail(dto.email);
    const user = await this.usersRepo.findOne({ where: { email } });
    if (!user) {
      // No revelar existencia del correo.
      return { message: 'Si el correo está registrado, recibirás un código de verificación.' };
    }

    const code = this.generateCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    // invalidar códigos previos no usados
    await this.resetRepo.update({ email, used: false }, { used: true });

    const row = this.resetRepo.create({ email, code, expiresAt, used: false });
    await this.resetRepo.save(row);

    await this.mail.sendPasswordResetCode(email, code);
    return { message: 'Si el correo está registrado, recibirás un código de verificación.' };
  }

  async verifyResetCode(dto: VerifyResetCodeDto): Promise<{ valid: boolean; message: string }> {
    const email = this.normalizeEmail(dto.email);
    const code = dto.code.trim();
    const row = await this.resetRepo.findOne({
      where: { email, code, used: false, expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });
    if (!row) {
      throw new BadRequestException('El código es inválido o ha expirado.');
    }
    return { valid: true, message: 'Código válido.' };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const email = this.normalizeEmail(dto.email);
    const code = dto.code.trim();
    const row = await this.resetRepo.findOne({
      where: { email, code, used: false, expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });
    if (!row) {
      throw new BadRequestException('El código es inválido o ha expirado.');
    }

    const user = await this.usersRepo.findOne({ where: { email } });
    if (!user) throw new NotFoundException('Usuario no encontrado.');

    // Nota: el proyecto actualmente almacena passwordHash como texto/base64 legado.
    // Mantenemos compatibilidad con el esquema existente.
    user.passwordHash = Buffer.from(dto.newPassword, 'utf8').toString('base64');
    await this.usersRepo.save(user);

    row.used = true;
    await this.resetRepo.save(row);
    await this.resetRepo.update({ email, used: false }, { used: true });

    return { message: 'Contraseña actualizada correctamente.' };
  }

  async requestRegistrationCode(dto: RequestRegistrationCodeDto): Promise<{ message: string }> {
    const email = this.normalizeEmail(dto.email);
    const fullName = dto.fullName.trim();
    assertCleanText(fullName, 'nombre');

    const existing = await this.usersRepo.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException('Este correo ya está registrado.');
    }

    const code = this.generateCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const passwordHash = Buffer.from(dto.password, 'utf8').toString('base64');

    await this.regRepo.update({ email, used: false }, { used: true });
    await this.regRepo.save(this.regRepo.create({ email, code, fullName, passwordHash, expiresAt, used: false }));

    await this.mail.sendRegistrationCode(email, code);
    return { message: 'Te enviamos un código de verificación a tu correo.' };
  }

  async verifyRegistrationCode(dto: VerifyRegistrationDto): Promise<{ message: string; user: { id: string; email: string; fullName: string; role: Role } }> {
    const email = this.normalizeEmail(dto.email);
    const code = dto.code.trim();

    const row = await this.regRepo.findOne({
      where: { email, code, used: false, expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });
    if (!row) {
      throw new BadRequestException('El código es inválido o ha expirado.');
    }

    const existing = await this.usersRepo.findOne({ where: { email } });
    if (existing) {
      row.used = true;
      await this.regRepo.save(row);
      throw new ConflictException('Este correo ya está registrado.');
    }

    try {
      const user = this.usersRepo.create({
        email,
        fullName: row.fullName,
        passwordHash: row.passwordHash,
        role: Role.STUDENT,
        isActive: true,
      });
      const saved = await this.usersRepo.save(user);

      row.used = true;
      await this.regRepo.save(row);
      await this.regRepo.update({ email, used: false }, { used: true });

      return {
        message: 'Registro verificado correctamente.',
        user: { id: saved.id, email: saved.email, fullName: saved.fullName, role: saved.role },
      };
    } catch (error: any) {
      if (error?.code === '23505') {
        throw new ConflictException('Este correo ya está registrado.');
      }
      throw error;
    }
  }
}
