import { IsString, IsOptional, IsArray } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApplyFeedbackDto {
  @ApiProperty({
    description: 'User feedback/instruction to apply to the generated code',
    example: 'Change the button color to blue and add a loading spinner',
  })
  @IsString()
  message: string;

  @ApiPropertyOptional({
    description:
      'Specific file paths to regenerate. If not provided, AI will determine which files to modify.',
    example: ['src/components/Button.tsx', 'src/styles.css'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetFiles?: string[];
}
