import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MailService } from './mail.service.js';
import { PasswordResetCodeEntity } from './password-reset.entity.js';
import { RegistrationCodeEntity } from './registration-code.entity.js';
import { UserEntity } from '../users/entities/users.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([PasswordResetCodeEntity, RegistrationCodeEntity, UserEntity])],
  controllers: [AuthController],
  providers: [AuthService, MailService],
  exports: [MailService],
})
export class AuthModule {}
