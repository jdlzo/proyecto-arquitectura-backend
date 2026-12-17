const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: mocks.createClient,
}));

import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { SupabaseEmailAuthService } from './supabase-email-auth.service.js';

describe('SupabaseEmailAuthService', () => {
  const configService = {
    get: vi.fn((key: string) => {
      if (key === 'SUPABASE_URL') return 'https://project.supabase.co';
      if (key === 'SUPABASE_KEY') return 'public-api-key';
      return undefined;
    }),
  };
  const auth = {
    signInWithOtp: vi.fn(),
    verifyOtp: vi.fn(),
  };
  let service: SupabaseEmailAuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    auth.signInWithOtp.mockResolvedValue({ error: null });
    auth.verifyOtp.mockResolvedValue({
      data: {
        user: {
          id: 'auth-user-id',
          user_metadata: { full_name: 'New User' },
        },
      },
      error: null,
    });
    mocks.createClient.mockReturnValue({ auth });
    service = new SupabaseEmailAuthService(configService as ConfigService);
  });

  it('requests a six-digit email OTP with the pending full name', async () => {
    await service.sendCode('new.user@example.com', 'New User');

    expect(mocks.createClient).toHaveBeenCalledWith(
      'https://project.supabase.co',
      'public-api-key',
      {
        auth: {
          autoRefreshToken: false,
          detectSessionInUrl: false,
          persistSession: false,
        },
      },
    );
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'new.user@example.com',
      options: {
        shouldCreateUser: true,
        data: { full_name: 'New User' },
      },
    });
  });

  it('verifies the email OTP and returns its Supabase user', async () => {
    await expect(service.verifyCode('new.user@example.com', '123456')).resolves.toMatchObject({
      id: 'auth-user-id',
      user_metadata: { full_name: 'New User' },
    });
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'new.user@example.com',
      token: '123456',
      type: 'email',
    });
  });

  it('rejects invalid Supabase OTPs', async () => {
    auth.verifyOtp.mockResolvedValue({
      data: { user: null },
      error: { status: 400, message: 'invalid token' },
    });

    await expect(service.verifyCode('new.user@example.com', '000000')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
