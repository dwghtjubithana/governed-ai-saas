import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export class StartImpersonationDto {
  @ApiProperty({ description: 'ID of the user to impersonate' })
  @IsUUID()
  @IsNotEmpty()
  targetUserId: string;

  @ApiProperty({ description: 'Reason for impersonation (required for audit)' })
  @IsString()
  @MinLength(10, { message: 'Reason must be at least 10 characters' })
  reason: string;

  @ApiPropertyOptional({
    description: 'Organization context for impersonation',
  })
  @IsOptional()
  @IsUUID()
  targetOrgId?: string;
}
