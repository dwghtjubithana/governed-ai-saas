import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsUUID,
  IsOptional,
  IsNumber,
  IsBoolean,
  Min,
  Max,
  MaxLength,
  MinLength,
} from 'class-validator';

export class StartWorkflowDto {
  @ApiProperty({
    description: 'The project ID to create a workflow for',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  @IsNotEmpty()
  projectId: string;

  @ApiProperty({
    description: 'The organization ID the project belongs to',
    example: '123e4567-e89b-12d3-a456-426614174001',
  })
  @IsUUID()
  @IsNotEmpty()
  organizationId: string;

  @ApiProperty({
    description: 'User intent describing what they want to accomplish',
    example: 'Build a todo app with user authentication and real-time sync',
    minLength: 10,
    maxLength: 10000,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Intent must be at least 10 characters' })
  @MaxLength(10000, { message: 'Intent must not exceed 10000 characters' })
  intent: string;

  @ApiPropertyOptional({
    description: 'Maximum token budget for the entire workflow',
    example: 100000,
    minimum: 10000,
    maximum: 500000,
  })
  @IsOptional()
  @IsNumber()
  @Min(10000)
  @Max(500000)
  tokenBudget?: number;

  @ApiPropertyOptional({
    description:
      'Enable quality mode for more thorough brainstorming. ' +
      'Uses all 5 agents (instead of 3 for simple projects), more debate rounds, ' +
      'and longer responses. This will use significantly more tokens.',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  qualityMode?: boolean;
}
