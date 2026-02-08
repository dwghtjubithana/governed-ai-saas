import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateSportsBookmakerProfileDto {
  @ApiProperty({ description: 'Organization ID', example: 'org-uuid' })
  @IsUUID()
  @IsNotEmpty()
  organizationId: string;

  @ApiProperty({ description: 'Profile name', example: 'Bet365 Main Profile' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({
    description: 'Optional profile description',
    example: 'Default soccer betting constraints',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    description: 'Set as default profile for organization',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiProperty({
    description: 'Sports bookmaker profile payload',
    example: {
      bookmakerProfile: {
        market: 'soccer',
        oddsFormat: 'decimal',
      },
      riskPolicy: {
        minEdgePercent: 1,
        maxStakePercentBankroll: 2,
      },
    },
  })
  @IsObject()
  profile: Record<string, unknown>;
}

