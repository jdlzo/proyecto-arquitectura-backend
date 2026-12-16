import { BadRequestException } from '@nestjs/common';
import { findProfanity } from './profanity.js';

export function assertCleanText(value: string | null | undefined, fieldLabel: string): void {
  if (value == null) return;
  const text = String(value).trim();
  if (!text) return;
  const hit = findProfanity(text);
  if (hit) {
    throw new BadRequestException(
      `El ${fieldLabel} contiene lenguaje inapropiado. Por favor modifícalo.`,
    );
  }
}
