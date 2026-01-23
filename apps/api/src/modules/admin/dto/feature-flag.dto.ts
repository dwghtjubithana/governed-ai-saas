import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FeatureFlagStatus, Plan } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreateFeatureFlagDto {
  @ApiProperty({
    description:
      'Unique key for the feature flag (lowercase, underscores allowed)',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z][a-z0-9_]*$/, {
    message: 'Key must be lowercase alphanumeric with underscores',
  })
  key: string;

  @ApiProperty({ description: 'Display name for the feature flag' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ description: 'Description of the feature flag' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    enum: FeatureFlagStatus,
    description: 'Status of the flag',
  })
  @IsOptional()
  @IsEnum(FeatureFlagStatus)
  status?: FeatureFlagStatus;

  @ApiPropertyOptional({ description: 'Percentage for rollout (0-100)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  percentage?: number;

  @ApiPropertyOptional({
    enum: Plan,
    isArray: true,
    description: 'Plans for which this flag is enabled',
  })
  @IsOptional()
  @IsArray()
  @IsEnum(Plan, { each: true })
  enabledForPlans?: Plan[];

  @ApiPropertyOptional({
    description: 'Organization IDs for which this flag is enabled',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledForOrgs?: string[];

  @ApiPropertyOptional({
    description: 'User IDs for which this flag is enabled',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledForUsers?: string[];
}

export class UpdateFeatureFlagDto {
  @ApiPropertyOptional({ description: 'Display name for the feature flag' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'Description of the feature flag' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    enum: FeatureFlagStatus,
    description: 'Status of the flag',
  })
  @IsOptional()
  @IsEnum(FeatureFlagStatus)
  status?: FeatureFlagStatus;

  @ApiPropertyOptional({ description: 'Percentage for rollout (0-100)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  percentage?: number;

  @ApiPropertyOptional({
    enum: Plan,
    isArray: true,
    description: 'Plans for which this flag is enabled',
  })
  @IsOptional()
  @IsArray()
  @IsEnum(Plan, { each: true })
  enabledForPlans?: Plan[];

  @ApiPropertyOptional({
    description: 'Organization IDs for which this flag is enabled',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledForOrgs?: string[];

  @ApiPropertyOptional({
    description: 'User IDs for which this flag is enabled',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledForUsers?: string[];
}
