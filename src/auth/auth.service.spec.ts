import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserEntity } from '../users/entities/users.entity.js';
import { AuthService } from './auth.service.js';
import { MailService } from './mail.service.js';
import { SupabaseEmailAuthService } from './supabase-email-auth.service.js';

describe('AuthService registration', () => {
  let service: AuthService;

  const userQueryBuilder = {
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(null),
  };
  const userRepository = {
    createQueryBuilder: vi.fn(() => userQueryBuilder),
    create: vi.fn((fields: Partial<UserEntity>) => ({
      id: 'new-user-id',
      ...fields,
    })),
    save: vi.fn(async (user: UserEntity) => user),
  };
  const manager = {
    getRepository: vi.fn(() => userRepository),
  };
  const dataSource = {
    manager,
    transaction: vi.fn(
      async (callback: (manager: typeof manager) => Promise<unknown>) => callback(manager),
    ),
  };
  const supabaseEmailAuth = {
    sendCode: vi.fn(),
    verifyCode: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    userQueryBuilder.getOne.mockResolvedValue(null);
    userRepository.save.mockImplementation(async (user) => user);
    supabaseEmailAuth.sendCode.mockResolvedValue(undefined);
    supabaseEmailAuth.verifyCode.mockResolvedValue({
      id: 'auth-user-id',
      user_metadata: { full_name: 'New User' },
    });
    dataSource.transaction.mockImplementation(async (callback) => callback(manager));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: DataSource, useValue: dataSource },
        { provide: SupabaseEmailAuthService, useValue: supabaseEmailAuth },
        { provide: MailService, useValue: { sendPasswordResetCode: vi.fn() } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('requests a Supabase email OTP after checking the account details', async () => {
    await expect(
      service.requestRegistrationCode({
        email: ' New.User@example.com ',
        fullName: 'New User',
      }),
    ).resolves.toEqual({ message: 'Código enviado. Revisa tu correo.' });

    expect(supabaseEmailAuth.sendCode).toHaveBeenCalledWith(
      'new.user@example.com',
      'New User',
    );
  });

  it('creates a public user only after Supabase verifies the OTP', async () => {
    supabaseEmailAuth.verifyCode.mockRejectedValueOnce(
      new UnauthorizedException('El código es incorrecto o ha expirado.'),
    );

    await expect(
      service.verifyRegistrationCode({
        email: 'new.user@example.com',
        code: '000000',
        password: 'StrongPass123!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(userRepository.save).not.toHaveBeenCalled();

    const result = await service.verifyRegistrationCode({
      email: 'new.user@example.com',
      code: '123456',
      password: 'StrongPass123!',
    });

    expect(result).toMatchObject({
      message: 'Cuenta creada correctamente.',
      user: {
        id: 'auth-user-id',
        email: 'new.user@example.com',
        fullName: 'New User',
      },
    });
    expect(userRepository.save).toHaveBeenCalledTimes(1);
    expect(userRepository.save.mock.calls[0][0].passwordHash).toBe(
      Buffer.from('StrongPass123!', 'latin1').toString('base64'),
    );
  });
});
