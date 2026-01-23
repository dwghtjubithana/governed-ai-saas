import { IsString, IsNumber, Min, Max, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateAgentConfidenceDto {
  @ApiProperty({
    description: 'The domain for which to update confidence',
    example: 'frontend',
  })
  @IsString()
  @MinLength(1)
  domain: string;

  @ApiProperty({
    description: 'The new confidence value (0-1)',
    example: 0.75,
    minimum: 0,
    maximum: 1,
  })
  @IsNumber()
  @Min(0)
  @Max(1)
  confidence: number;
}
