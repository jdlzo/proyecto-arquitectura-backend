import { Test, TestingModule } from '@nestjs/testing';
import { ReviewsService } from './reviews.service';

describe('ReviewsService', () => {
  let service: ReviewsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ReviewsService],
    }).compile();

    service = module.get<ReviewsService>(ReviewsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects offensive comments when creating a review', async () => {
    await expect(
      service.create({
        placeId: '00000000-0000-4000-8000-000000000001',
        comment: 'Este lugar es una MIERDA',
      }),
    ).rejects.toThrow('Texto contiene lenguaje inapropiado');
  });

  it('rejects offensive comments when updating a review', async () => {
    await expect(
      service.update('review-id', { comment: 'Este lugar es una mierda' }),
    ).rejects.toThrow('Texto contiene lenguaje inapropiado');
  });
});
