import { IsString, MinLength, IsOptional, IsEnum, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Plan } from '@prisma/client';

export class CreateOrganizationDto {
  @ApiProperty({
    description: 'Organization name',
    example: 'Acme Corporation',
  })
  @IsString()
  @MinLength(1)
  name: string;

  @ApiProperty({
    description: 'URL-friendly slug (lowercase letters, numbers, hyphens)',
    example: 'acme-corp',
  })
  @IsString()
  @MinLength(2)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Slug must contain only lowercase letters, numbers, and hyphens',
  })
  slug: string;

  @ApiPropertyOptional({
    enum: Plan,
    description: 'Organization plan (defaults to "free")',
    example: 'free',
  })
  @IsOptional()
  @IsEnum(Plan)
  plan?: Plan;

  @ApiPropertyOptional({
    description: 'User ID to make the owner of this organization',
    example: 'cuid-user-id',
  })
  @IsOptional()
  @IsString()
  ownerId?: string;
}
