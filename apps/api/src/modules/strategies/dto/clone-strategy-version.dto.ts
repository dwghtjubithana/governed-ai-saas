import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CloneStrategyVersionDto {
  @ApiPropertyOptional({
    description: 'Optional label for the cloned version',
    example: 'v1.2',
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @ApiPropertyOptional({
    description: 'Optional summary override for the cloned version',
    example: 'Cloned from v1.1 with new filters',
    maxLength: 4000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  summary?: string;
}
