import { ApiProperty } from '@nestjs/swagger';
import { IsObject, IsNotEmpty } from 'class-validator';

export class UpdateFilesDto {
  @ApiProperty({
    description: 'Map of file paths to content',
    example: {
      'index.html': '<!DOCTYPE html><html>...</html>',
      'styles.css': 'body { margin: 0; }',
    },
  })
  @IsObject()
  @IsNotEmpty()
  files: Record<string, string>;
}
