import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ClassifyDto {
  @ApiProperty({
    description: 'User intent describing what they want to accomplish',
    example: 'Build a todo app with user authentication and real-time sync',
    minLength: 10,
    maxLength: 5000,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Intent must be at least 10 characters' })
  @MaxLength(5000, { message: 'Intent must not exceed 5000 characters' })
  intent: string;
}
