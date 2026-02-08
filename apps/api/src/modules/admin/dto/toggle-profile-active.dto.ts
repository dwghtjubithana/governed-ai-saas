import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class ToggleProfileActiveDto {
  @ApiProperty({ description: 'Whether profile should be active' })
  @IsBoolean()
  active: boolean;
}

