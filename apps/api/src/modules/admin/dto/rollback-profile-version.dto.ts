import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class RollbackProfileVersionDto {
  @ApiProperty({ description: 'Target version number to rollback to', example: 1 })
  @IsInt()
  @Min(1)
  version: number;
}

