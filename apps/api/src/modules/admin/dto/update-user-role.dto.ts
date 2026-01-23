import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

export class UpdateUserRoleDto {
  @ApiProperty({
    enum: UserRole,
    description: 'The new role for the user',
    example: 'admin',
  })
  @IsEnum(UserRole)
  role: UserRole;
}
