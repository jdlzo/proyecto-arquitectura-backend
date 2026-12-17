import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from '../users/entities/users.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MailService } from './mail.service.js';
import { PasswordResetCodeEntity } from './password-reset.entity.js';
import { SupabaseEmailAuthService } from './supabase-email-auth.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, PasswordResetCodeEntity])],
  controllers: [AuthController],
  providers: [AuthService, MailService, SupabaseEmailAuthService],
})
export class AuthModule {}
