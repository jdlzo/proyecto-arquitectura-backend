import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from '../users/entities/users.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { RegistrationVerificationEntity } from './entities/registration-verification.entity.js';
import { RegistrationMailerService } from './registration-mailer.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, RegistrationVerificationEntity])],
  controllers: [AuthController],
  providers: [AuthService, RegistrationMailerService],
})
export class AuthModule {}
