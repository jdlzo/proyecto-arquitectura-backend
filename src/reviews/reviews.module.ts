import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ReviewsService } from './reviews.service.js';
import { ReviewsController } from './reviews.controller.js';
import { reviewsentity } from './entities/reviews.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([reviewsentity]),
  ],
  controllers: [ReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}