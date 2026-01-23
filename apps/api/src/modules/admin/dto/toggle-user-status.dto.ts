import { IsBoolean } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ToggleUserStatusDto {
  @ApiProperty({
    description: 'Whether to disable the user account',
    example: true,
  })
  @IsBoolean()
  disabled: boolean;
}
