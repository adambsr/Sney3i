import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { LlmClient } from './llm.client';
import { SqlValidator } from './sql-validator';

@Module({
  controllers: [AiController],
  providers: [AiService, LlmClient, SqlValidator],
})
export class AiModule {}
