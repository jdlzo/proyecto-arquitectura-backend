import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class RequestRegistrationCodeDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(30)
  fullName!: string;
}

export class VerifyRegistrationCodeDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(64)
  @Matches(/^[^\u0100-\u{10FFFF}]+$/u)
  password!: string;
}
