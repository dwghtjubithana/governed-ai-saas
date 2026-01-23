import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AnalyzeIntentDto {
  @ApiProperty({
    description: 'The project ID to analyze intent for',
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
}
