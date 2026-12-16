import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt, createHmac, timingSafeEqual } from 'node:crypto';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { Role, UserEntity } from '../users/entities/users.entity.js';
import { RequestRegistrationCodeDto, VerifyRegistrationCodeDto } from './dto/registration.dto.js';
import { RegistrationVerificationEntity } from './entities/registration-verification.entity.js';
import { RegistrationMailerService } from './registration-mailer.service.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const VERIFY_RETRY_WINDOW_MS = 2 * 60 * 1000;

type PublicRegisteredUser = Pick<UserEntity, 'id' | 'email' | 'fullName' | 'role'>;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly registrationMailer: RegistrationMailerService,
  ) {}

  async requestRegistrationCode(dto: RequestRegistrationCodeDto) {
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.fullName.trim();

    await this.assertAccountAvailable(this.dataSource.manager, email, fullName);

    const repository = this.dataSource.getRepository(RegistrationVerificationEntity);
    const previous = await repository.findOneBy({ email });
    const now = new Date();

    if (previous?.verifiedAt && previous.userId) {
      throw new ConflictException('Este correo ya está registrado.');
    }
    if (previous && now.getTime() - previous.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
      throw new HttpException('Espera un minuto antes de solicitar otro código.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(100_000, 1_000_000));
    const codeHash = this.hashCode(email, code);
    const verification = repository.create({
      email,
      codeHash,
      fullName,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      lastSentAt: now,
      attempts: 0,
      verifiedAt: null,
      userId: null,
    });

    await repository.save(verification);

    try {
      await this.registrationMailer.sendCode(email, code);
    } catch (error) {
      await repository.delete({ email, codeHash });
      throw error;
    }

    return { message: 'Código enviado. Revisa tu correo.' };
  }

  async verifyRegistrationCode(dto: VerifyRegistrationCodeDto): Promise<{
    message: string;
    user: PublicRegisteredUser;
  }> {
    const email = dto.email.trim().toLowerCase();

    try {
      const result = await this.dataSource.transaction(async (manager) => {
        const verification = await manager
          .getRepository(RegistrationVerificationEntity)
          .createQueryBuilder('verification')
          .setLock('pessimistic_write')
          .where('verification.email = :email', { email })
          .getOne();

        if (!verification) {
          throw new UnauthorizedException('El código es incorrecto o expiró.');
        }

        if (verification.verifiedAt && verification.userId) {
          if (Date.now() - verification.verifiedAt.getTime() > VERIFY_RETRY_WINDOW_MS) {
            throw new UnauthorizedException('El código ya fue utilizado.');
          }
          const existingUser = await manager.findOne(UserEntity, {
            where: { id: verification.userId },
          });
          if (existingUser) {
            return {
              message: 'La cuenta ya fue creada.',
              user: this.toPublicUser(existingUser),
            };
          }
        }

        if (verification.attempts >= 5) {
          throw new UnauthorizedException('El código es incorrecto o expiró.');
        }
        if (
          verification.expiresAt.getTime() <= Date.now() ||
          !this.codeMatches(email, dto.code, verification.codeHash)
        ) {
          verification.attempts += 1;
          await manager.save(verification);
          return null;
        }

        await this.assertAccountAvailable(manager, email, verification.fullName);

        const userRepository = manager.getRepository(UserEntity);
        const user = await userRepository.save(
          userRepository.create({
            email,
            fullName: verification.fullName,
            passwordHash: Buffer.from(dto.password, 'latin1').toString('base64'),
            role: Role.STUDENT,
            isActive: true,
          }),
        );

        verification.verifiedAt = new Date();
        verification.userId = user.id;
        await manager.save(verification);

        return { message: 'Cuenta creada correctamente.', user: this.toPublicUser(user) };
      });
      if (!result) {
        throw new UnauthorizedException('El código es incorrecto o expiró.');
      }
      return result;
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

  private hashCode(email: string, code: string): string {
    const secret = this.configService.get<string>('REGISTRATION_CODE_SECRET');
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      this.logger.error('REGISTRATION_CODE_SECRET falta o tiene menos de 32 bytes.');
      throw new InternalServerErrorException('El servicio de registro no está configurado.');
    }

    return createHmac('sha256', secret).update(`${email}:${code}`).digest('hex');
  }

  private codeMatches(email: string, code: string, storedHash: string): boolean {
    const submittedHash = Buffer.from(this.hashCode(email, code), 'hex');
    const expectedHash = Buffer.from(storedHash, 'hex');
    return (
      submittedHash.length === expectedHash.length &&
      timingSafeEqual(submittedHash, expectedHash)
    );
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
