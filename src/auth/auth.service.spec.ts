import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserEntity } from '../users/entities/users.entity.js';
import { AuthService } from './auth.service.js';
import { RegistrationVerificationEntity } from './entities/registration-verification.entity.js';
import { MailService } from './mail.service.js';
import { RegistrationMailerService } from './registration-mailer.service.js';

describe('AuthService registration', () => {
  let service: AuthService;
  let savedVerification: RegistrationVerificationEntity | null = null;
  let sentCode = '';

  const userQueryBuilder = {
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(null),
  };
  const verificationQueryBuilder = {
    setLock: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn(async () => savedVerification),
  };
  const userRepository = {
    createQueryBuilder: vi.fn(() => userQueryBuilder),
    create: vi.fn((fields: Partial<UserEntity>) => ({
      id: 'new-user-id',
      ...fields,
    })),
    save: vi.fn(async (user: UserEntity) => user),
  };
  const verificationRepository = {
    findOneBy: vi.fn().mockResolvedValue(null),
    create: vi.fn((fields: Partial<RegistrationVerificationEntity>) => ({
      ...fields,
    })),
    save: vi.fn(async (verification: RegistrationVerificationEntity) => {
      savedVerification = verification;
      return verification;
    }),
    delete: vi.fn(),
    createQueryBuilder: vi.fn(() => verificationQueryBuilder),
  };
  const manager = {
    getRepository: vi.fn((entity: unknown) =>
      entity === UserEntity ? userRepository : verificationRepository,
    ),
    save: vi.fn(async (verification: RegistrationVerificationEntity) => verification),
    findOne: vi.fn(),
  };
  const dataSource = {
    manager,
    getRepository: vi.fn(() => verificationRepository),
    transaction: vi.fn(
      async (callback: (manager: typeof manager) => Promise<unknown>) => callback(manager),
    ),
  };
  const configService = { get: vi.fn(() => 'test-registration-secret-0123456789') };
  const registrationMailer = {
    sendCode: vi.fn(async (_email: string, code: string) => {
      sentCode = code;
    }),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    savedVerification = null;
    sentCode = '';
    userQueryBuilder.getOne.mockResolvedValue(null);
    verificationRepository.findOneBy.mockResolvedValue(null);
    verificationQueryBuilder.getOne.mockImplementation(async () => savedVerification);
    verificationRepository.save.mockImplementation(async (verification) => {
      savedVerification = verification;
      return verification;
    });
    registrationMailer.sendCode.mockImplementation(async (_email, code) => {
      sentCode = code;
    });
    dataSource.transaction.mockImplementation(async (callback) => callback(manager));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: DataSource, useValue: dataSource },
        { provide: ConfigService, useValue: configService },
        { provide: RegistrationMailerService, useValue: registrationMailer },
        { provide: MailService, useValue: { sendPasswordResetCode: vi.fn() } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('sends a six-digit code and stores only its HMAC', async () => {
    await expect(
      service.requestRegistrationCode({
        email: ' New.User@example.com ',
        fullName: 'New User',
      }),
    ).resolves.toEqual({ message: 'Código enviado. Revisa tu correo.' });

    expect(sentCode).toMatch(/^\d{6}$/);
    expect(registrationMailer.sendCode).toHaveBeenCalledWith(
      'new.user@example.com',
      sentCode,
    );
    expect(savedVerification?.codeHash).not.toBe(sentCode);
    expect(savedVerification).not.toHaveProperty('passwordHash');
  });

  it('does not create an account for an invalid code and creates one after verification', async () => {
    await service.requestRegistrationCode({
      email: 'new.user@example.com',
      fullName: 'New User',
    });

    await expect(
      service.verifyRegistrationCode({
        email: 'new.user@example.com',
        code: '000000',
        password: 'StrongPass123!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(userRepository.save).not.toHaveBeenCalled();
    expect(savedVerification?.attempts).toBe(1);

    const result = await service.verifyRegistrationCode({
      email: 'new.user@example.com',
      code: sentCode,
      password: 'StrongPass123!',
    });

    expect(result.user).toMatchObject({
      id: 'new-user-id',
      email: 'new.user@example.com',
      fullName: 'New User',
    });
    expect(userRepository.save).toHaveBeenCalledTimes(1);
    expect(userRepository.save.mock.calls[0][0].passwordHash).toBe(
      Buffer.from('StrongPass123!', 'latin1').toString('base64'),
    );
    expect(savedVerification?.verifiedAt).toBeInstanceOf(Date);
  });

  it('rejects verification after five incorrect attempts', async () => {
    await service.requestRegistrationCode({
      email: 'new.user@example.com',
      fullName: 'New User',
    });

    if (!savedVerification) throw new Error('Expected a pending verification.');
    savedVerification.attempts = 5;

    await expect(
      service.verifyRegistrationCode({
        email: 'new.user@example.com',
        code: sentCode,
        password: 'StrongPass123!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(userRepository.save).not.toHaveBeenCalled();
  });
});
