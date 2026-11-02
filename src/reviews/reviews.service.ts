import { Injectable, BadRequestException, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { supabase } from '../supabase/supabase.client.js';
import { CreateReviewDto } from './dto/create-review.dto.js';
import { UpdateReviewDto } from './dto/update-review.dto.js';

const OFFENSIVE_WORDS = [
  // 1. Vulgaridades directas sobre la comida o el lugar
  'mierda',
  'verga',
  'porquería',
  'asco',
  'asquerosidad',
  'vomitivo',
  'cagadera', 
  'valen v',
  
  // 2. Insultos al personal, meseros o dueños
  'hijos de puta',
  'hdp',
  'putos',
  'mmv',
  'cojudos',
  'gil',
  'giles',
  'imbéciles',
  'estúpidos',
  'muertos de hambre',
  'miserables',
  
  // 3. Acusaciones difamatorias (opcional, pero común en reseñas)
  'ladrones',
  'rateros',
  'estafadores',
  'roban',
];

function containsOffensive(text: string): boolean {
  const lowered = text.toLowerCase();
  return OFFENSIVE_WORDS.some((word) => lowered.includes(word));
}

@Injectable()
export class ReviewsService {
  async create(createDto: CreateReviewDto) {
    if (containsOffensive(createDto.text)) {
      throw new BadRequestException('Texto contiene lenguaje inapropiado');
    }

    // Insert review
    const { data: review, error: insertError } = await supabase
      .from('reviews')
      .insert([
        {
          user_id: createDto.userId,
          place_id: createDto.placeId,
          rating: createDto.rating,
          text: createDto.text,
        },
      ])
      .single();

    if (insertError) {
      throw new InternalServerErrorException(insertError.message);
    }

    // Recalculate average rating for the place
    await this.updatePlaceAverageRating(createDto.placeId);

    return review;
  }

  async findAll() {
    const { data, error } = await supabase.from('reviews').select('*');
    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return data;
  }

  async findOne(id: string) {
    const { data, error } = await supabase
      .from('reviews')
      .select('*')
      .eq('id', id)
      .single();
    if (error) {
      if (error.code === 'PGRST116') {
        // not found
        throw new NotFoundException('Reseña no encontrada');
      }
      throw new InternalServerErrorException(error.message);
    }
    return data;
  }

  async update(id: string, updateDto: UpdateReviewDto) {
    if (updateDto.text && containsOffensive(updateDto.text)) {
      throw new BadRequestException('Texto contiene lenguaje inapropiado');
    }

    const { data: existing, error: findError } = await supabase
      .from('reviews')
      .select('place_id')
      .eq('id', id)
      .single();
    if (findError) {
      if (findError.code === 'PGRST116') throw new NotFoundException('Reseña no encontrada');
      throw new InternalServerErrorException(findError.message);
    }
    const placeId = existing.place_id;

    const { data: updated, error: updateError } = await supabase
      .from('reviews')
      .update({
        rating: updateDto.rating,
        text: updateDto.text,
      })
      .eq('id', id)
      .single();
    if (updateError) {
      throw new InternalServerErrorException(updateError.message);
    }

    // Recalculate average rating
    await this.updatePlaceAverageRating(placeId);

    return updated;
  }

  async remove(id: string) {
    // Get place_id before deletion to recalc avg later
    const { data: existing, error: findError } = await supabase
      .from('reviews')
      .select('place_id')
      .eq('id', id)
      .single();
    if (findError) {
      if (findError.code === 'PGRST116') throw new NotFoundException('Reseña no encontrada');
      throw new InternalServerErrorException(findError.message);
    }
    const placeId = existing.place_id;

    const { error: delError } = await supabase.from('reviews').delete().eq('id', id);
    if (delError) {
      throw new InternalServerErrorException(delError.message);
    }

    // Recalculate average rating after deletion
    await this.updatePlaceAverageRating(placeId);
    return { message: 'Reseña eliminada' };
  }

  private async updatePlaceAverageRating(placeId: string) {
    const { data: avgData, error: avgError } = await supabase
      .from('reviews')
      .select('rating', { count: 'exact', head: false })
      .eq('place_id', placeId);
    if (avgError) {
      throw new InternalServerErrorException('Error al calcular promedio: ' + avgError.message);
    }
    if (!avgData || avgData.length === 0) {
      // No reviews left, set average to null or 0
      const { error: updErr } = await supabase
        .from('places')
        .update({ average_rating: null })
        .eq('id', placeId);
      if (updErr) throw new InternalServerErrorException(updErr.message);
      return;
    }
    const sum = avgData.reduce((acc: number, cur: { rating: number; }) => acc + (cur.rating as number), 0);
    const avg = sum / avgData.length;
    const { error: updError } = await supabase
      .from('places')
      .update({ average_rating: avg })
      .eq('id', placeId);
    if (updError) {
      throw new InternalServerErrorException('Error al actualizar average_rating: ' + updError.message);
    }
  }
}
