import { Global, Module } from '@nestjs/common';
import { InputSanitizerService } from './input-sanitizer.service';

@Global()
@Module({
  providers: [InputSanitizerService],
  exports: [InputSanitizerService],
})
export class SecurityModule {}
