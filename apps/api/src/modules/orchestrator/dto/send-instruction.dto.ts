import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

export class SendInstructionDto {
  @ApiProperty({
    description: 'The instruction message to send to the AI',
    example: 'Add dark mode support to the UI',
    maxLength: 2000,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message: string;
}
