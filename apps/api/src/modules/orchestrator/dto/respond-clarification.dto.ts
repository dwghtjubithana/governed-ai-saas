import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class RespondClarificationDto {
  @ApiPropertyOptional({
    description: 'Clarification request ID to ensure the response matches',
    example: 'clarification_1700000000000_abcd1234',
  })
  @IsString()
  @IsOptional()
  clarificationId?: string;

  @ApiProperty({
    description: 'The selected option ID if user picked from predefined options',
    example: 'option_1',
  })
  @IsString()
  @IsOptional()
  selectedOptionId?: string;

  @ApiPropertyOptional({
    description: 'Custom response text if user provided their own answer',
    example: 'I want a modern minimalist design with blue accents',
  })
  @IsString()
  @IsOptional()
  customResponse?: string;

  @ApiPropertyOptional({
    description: 'Additional context or notes from the user',
    example: 'Also keep in mind this is for a mobile-first audience',
  })
  @IsString()
  @IsOptional()
  additionalContext?: string;
}
