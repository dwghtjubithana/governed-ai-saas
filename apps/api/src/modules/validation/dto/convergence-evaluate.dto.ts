import { IsString } from 'class-validator';

export class ConvergenceEvaluateDto {
  @IsString()
  turnId: string;
}
